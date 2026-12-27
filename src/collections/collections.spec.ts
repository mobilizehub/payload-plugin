import type { CollectionBeforeChangeHook, Field, PayloadRequest, TabsField } from 'payload'

import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { MetricsCards } from '../components/broadcast-metrics-card.js'
import { unsubscribeHandler } from '../endpoints/unsubscribeHandler.js'
import { mobilizehubPlugin } from '../index.js'
import { createSendBroadcastsTask } from '../tasks/sendBroadcastsTask.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { generateUnsubscribeToken } from '../utils/unsubscribe-token.js'
import { generateBroadcastsCollection } from './broadcasts/generateBroadcastsCollection.js'
import { generateContactsCollection } from './contacts/generateContactsCollection.js'
import { generateDonationsCollection } from './donations/generateDonationsCollection.js'
import { generateEmailsCollection } from './emails/generateEmailsCollection.js'
import { generateFormSubmissionsCollection } from './form-submissions/generateFormSubmissionsCollection.js'
import { generateTagsCollection } from './tags/generateTagsCollection.js'
import { generateTransactionsCollection } from './transactions/generateTransactionsCollection.js'

process.env.PAYLOAD_SECRET = 'test-secret'

const email = {
  name: 'test',
  defaultFromAddress: 'dev@example.com',
  defaultFromName: 'Dev',
  render: () => '',
  sendEmail: () => Promise.resolve(),
}

/** Every plugin collection renamed, so no default slug is valid anywhere. */
const renamed = {
  broadcastsOverrides: { slug: 'mh-broadcasts' },
  contactsOverrides: { slug: 'mh-contacts' },
  donationsOverrides: { slug: 'mh-donations' },
  email: () => email,
  emailsOverrides: { slug: 'mh-emails' },
  formsOverrides: { slug: 'mh-forms' },
  formSubmissionsOverrides: { slug: 'mh-form-submissions' },
  lettersOverrides: { slug: 'mh-letters' },
  letterSubmissionsOverrides: { slug: 'mh-letter-submissions' },
  payments: {
    currencies: [{ code: 'NZD', decimals: 2 }],
    stripe: { secretKey: 'sk_test_123' },
  },
  petitionSignaturesOverrides: { slug: 'mh-petition-signatures' },
  petitionsOverrides: { slug: 'mh-petitions' },
  tagsOverrides: { slug: 'mh-tags' },
  transactionsOverrides: { slug: 'mh-transactions' },
} as unknown as MobilizehubPluginConfig

const defaultSlugs = Object.values(getCollectionSlugs({})).filter(
  (slug) => slug !== 'emailUnsubscribeTokens',
)

/**
 * A stand-in for `req.payload` that records which collection each Local API
 * call targets and answers with whatever `respond` returns for it.
 */
const recordingPayload = (respond: (collection: string, op: string) => unknown) => {
  const calls: string[] = []
  const op =
    (name: string) =>
    ({ collection }: { collection: string }) => {
      calls.push(collection)
      return Promise.resolve(respond(collection, name))
    }

  return {
    calls,
    payload: {
      count: op('count'),
      db: { count: op('count') },
      find: op('find'),
      findByID: op('findByID'),
      jobs: { queue: () => Promise.resolve() },
      logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
      update: op('update'),
    },
  }
}

describe('collection config', () => {
  it('keeps the status-sync hook when emailsOverrides sets beforeChange', () => {
    const custom: CollectionBeforeChangeHook = ({ data }) => data

    const collection = generateEmailsCollection({
      email: () => email,
      emailsOverrides: { hooks: { beforeChange: [custom] } },
    })

    expect(collection.hooks?.beforeChange).toHaveLength(2)
    expect(collection.hooks?.beforeChange).toContain(custom)
  })

  it('honours admin.hidden: false on collections hidden by default', () => {
    const config = {
      formSubmissionsOverrides: { admin: { hidden: false } },
    } as unknown as MobilizehubPluginConfig

    expect(generateFormSubmissionsCollection(config).admin?.hidden).toBe(false)
    expect(generateFormSubmissionsCollection({} as MobilizehubPluginConfig).admin?.hidden).toBe(
      true,
    )
  })

  it('shows tags in the admin nav unless hidden', () => {
    expect(generateTagsCollection({}).admin?.hidden).toBe(false)
    expect(generateTagsCollection({ tagsOverrides: { admin: { hidden: true } } }).admin?.hidden).toBe(
      true,
    )
  })

  it('requires unique tag names', () => {
    const name = generateTagsCollection({}).fields.find((f) => 'name' in f && f.name === 'name')
    expect(name && 'unique' in name && name.unique).toBe(true)
    expect(name && 'required' in name && name.required).toBe(true)
  })

  it('only lets logged-in users delete or edit draft broadcasts', () => {
    const access = generateBroadcastsCollection({ email: () => email }).access
    const user = { req: { user: { id: 1 } } } as never
    const anon = { req: { user: null } } as never
    const drafts = { status: { equals: 'draft' } }

    expect(access?.delete?.(user)).toEqual(drafts)
    expect(access?.update?.(user)).toEqual(drafts)
    expect(access?.delete?.(anon)).toBe(false)
  })

  it('lists petition signatures and letters sent on contacts, when turned on', () => {
    const joins = (config: Parameters<typeof generateContactsCollection>[0]) => {
      const tabs = generateContactsCollection(config).fields.find(
        (f): f is TabsField => f.type === 'tabs',
      )?.tabs
      const submissions = tabs?.find((t) => t.label === 'Submissions')?.fields ?? []
      return submissions.flatMap((f) => ('name' in f ? [f.name] : []))
    }

    expect(joins({})).toEqual(['formSubmissions', 'petitionSignatures', 'letterSubmissions'])
    expect(joins({ letters: false, petitions: false })).toEqual(['formSubmissions'])
  })
})

describe('donations', () => {
  const payments = {
    currencies: [
      { code: 'NZD', decimals: 2 },
      { code: 'JPY', decimals: 0 },
    ],
    stripe: { secretKey: 'sk_test_123' },
  }
  const collection = generateDonationsCollection({ email: () => email, payments })

  const find = (fields: Field[], name: string): Field | undefined => {
    for (const f of fields) {
      if ('name' in f && f.name === name) {
        return f
      }
      const nested =
        'tabs' in f
          ? find(f.tabs.flatMap((t) => t.fields), name)
          : 'fields' in f
            ? find(f.fields, name)
            : undefined
      if (nested) {
        return nested
      }
    }
  }

  const validate = (name: string, value: unknown, data: Record<string, unknown>) => {
    const field = find(collection.fields, name) as { validate?: (...args: unknown[]) => unknown }
    return field.validate?.(value, { data })
  }

  const page = { allowCustomAmount: true, currency: 'NZD', minimumAmount: 5 }

  it('defaults to the default currency and offers the configured ones', () => {
    const currency = find(collection.fields, 'currency') as { defaultValue: string; options: string[] }

    expect(currency.defaultValue).toBe('NZD')
    expect(currency.options).toEqual(['NZD', 'JPY'])
  })

  it('rejects amounts below the minimum or more precise than the currency', () => {
    expect(validate('amount', 10, page)).toBe(true)
    expect(validate('amount', 2, page)).toMatch(/minimum/)
    expect(validate('amount', 10.505, page)).toMatch(/decimal places/)
    expect(validate('amount', 10.5, { ...page, currency: 'JPY' })).toMatch(/whole numbers/)
    expect(validate('defaultAmount', 2, page)).toMatch(/minimum/)
    expect(validate('minimumAmount', 0.001, page)).toMatch(/decimal places/)
  })

  it('needs suggested amounts, and a default among them, when custom amounts are off', () => {
    const fixed = { ...page, allowCustomAmount: false, amounts: [{ amount: 10 }, { amount: 25 }] }

    expect(validate('amounts', [], { ...fixed, amounts: [] })).toMatch(/at least one/)
    expect(validate('amounts', fixed.amounts, fixed)).toBe(true)
    expect(validate('defaultAmount', 25, fixed)).toBe(true)
    expect(validate('defaultAmount', 30, fixed)).toMatch(/suggested amounts/)
    expect(validate('defaultAmount', 30, page)).toBe(true)
  })

  it('offers one-off giving by default, with a default among the frequencies', () => {
    const frequencies = find(collection.fields, 'frequencies') as { defaultValue: string[] }

    expect(frequencies.defaultValue).toEqual(['one-off'])
    expect(validate('defaultFrequency', 'monthly', { frequencies: ['one-off', 'monthly'] })).toBe(
      true,
    )
    expect(validate('defaultFrequency', 'yearly', { frequencies: ['one-off', 'monthly'] })).toMatch(
      /one of the frequencies/,
    )
  })

  it('is added with payments, unless donations are turned off', async () => {
    const slugsFor = async (options: Record<string, unknown>) =>
      (
        await buildConfig({
          collections: [{ slug: 'users', auth: true, fields: [] }],
          db: sqliteAdapter({ client: { url: 'file::memory:' } }),
          editor: lexicalEditor(),
          plugins: [mobilizehubPlugin({ email: () => email, ...options })],
          secret: 'test-secret',
        })
      ).collections.map((c) => c.slug)

    expect(await slugsFor({})).not.toContain('donations')
    expect(await slugsFor({ payments })).toContain('donations')
    expect(await slugsFor({ payments: { ...payments, donations: false } })).not.toContain(
      'donations',
    )
  })
})

describe('transactions', () => {
  const payments = {
    currencies: [{ code: 'NZD', decimals: 2 }],
    stripe: { secretKey: 'sk_live_123' },
  }
  const collection = generateTransactionsCollection({ email: () => email, payments })
  const flatten = (fields: Field[]): Field[] =>
    fields.flatMap((f) => ('fields' in f && !('name' in f) ? flatten(f.fields) : [f]))
  const field = (name: string) =>
    flatten(collection.fields).find((f) => 'name' in f && f.name === name)
  const user = { req: { user: { id: 1 } } } as never

  it('lets staff read transactions but never write them', () => {
    expect(collection.access?.read?.(user)).toBe(true)
    expect(collection.access?.read?.({ req: { user: null } } as never)).toBe(false)
    expect(collection.access?.create?.(user)).toBe(false)
    expect(collection.access?.update?.(user)).toBe(false)
    expect(collection.access?.delete?.(user)).toBe(false)
  })

  it('keeps one transaction per PaymentIntent and per invoice', () => {
    for (const name of ['stripePaymentIntentId', 'stripeInvoiceId']) {
      const f = field(name)
      expect(f && 'unique' in f && f.unique).toBe(true)
    }
  })

  it("adds a View in Stripe button for the PaymentIntent, in the key's mode", () => {
    expect(collection.admin?.components?.edit?.beforeDocumentControls).toEqual([
      {
        clientProps: { mode: 'live' },
        path: '@mobilizehub/payload-plugin/client#ViewInStripeButton',
      },
    ])
  })

  it('is only added, with the Transactions tab on contacts, when payments are on', async () => {
    const build = (options: MobilizehubPluginConfig) =>
      buildConfig({
        collections: [{ slug: 'users', auth: true, fields: [] }],
        db: sqliteAdapter({ client: { url: 'file::memory:' } }),
        editor: lexicalEditor(),
        plugins: [mobilizehubPlugin(options)],
        secret: 'test-secret',
      })
    const tabsOf = (config: Awaited<ReturnType<typeof build>>) =>
      config.collections
        .find((c) => c.slug === 'contacts')
        ?.fields.find((f): f is TabsField => f.type === 'tabs')
        ?.tabs.map((t) => t.label)
    const slugsOf = (config: Awaited<ReturnType<typeof build>>) =>
      config.collections.map((c) => c.slug)

    const off = await build({ email: () => email })
    const on = await build({ email: () => email, payments })

    expect(slugsOf(off)).not.toContain('transactions')
    expect(tabsOf(off)).not.toContain('Transactions')
    expect(slugsOf(on)).toContain('transactions')
    expect(tabsOf(on)).toContain('Transactions')
  })

  it('adds memberships, members, a Memberships tab and a Membership field on actions unless turned off', async () => {
    const build = (options: MobilizehubPluginConfig) =>
      buildConfig({
        collections: [{ slug: 'users', auth: true, fields: [] }],
        db: sqliteAdapter({ client: { url: 'file::memory:' } }),
        editor: lexicalEditor(),
        plugins: [mobilizehubPlugin(options)],
        secret: 'test-secret',
      })
    const hasMembershipField = (collection: { fields: Field[] } | undefined) =>
      JSON.stringify(collection?.fields ?? []).includes('"name":"membership"')
    const hasMemberships = (config: Awaited<ReturnType<typeof build>>) => ({
      collections: ['memberships', 'members'].every((slug) =>
        config.collections.some((c) => c.slug === slug),
      ),
      fields: ['forms', 'petitions', 'letters'].every((slug) =>
        hasMembershipField(config.collections.find((c) => c.slug === slug)),
      ),
      tab: Boolean(
        config.collections
          .find((c) => c.slug === 'contacts')
          ?.fields.find((f): f is TabsField => f.type === 'tabs')
          ?.tabs.some((t) => t.label === 'Memberships'),
      ),
    })

    // Memberships don't need payments.
    expect(hasMemberships(await build({ email: () => email }))).toEqual({
      collections: true,
      fields: true,
      tab: true,
    })
    expect(
      hasMembershipField(
        (await build({ email: () => email, payments })).collections.find(
          (c) => c.slug === 'donations',
        ),
      ),
    ).toBe(true)
    expect(hasMemberships(await build({ email: () => email, memberships: false }))).toEqual({
      collections: false,
      fields: false,
      tab: false,
    })
  })

})

describe('broadcasts layout', () => {
  const fields = generateBroadcastsCollection({ email: () => email }).fields
  const position = (name: string) => {
    const field = fields.find((f) => 'name' in f && f.name === name)
    return field && 'admin' in field ? field.admin?.position : undefined
  }
  const tabs = fields.find((f): f is TabsField => f.type === 'tabs')?.tabs ?? []
  const named = (list: Field[]) => list.flatMap((f) => ('name' in f ? [f.name] : []))

  it('puts name first, in the sidebar', () => {
    expect(named(fields)[0]).toBe('name')
    expect(position('name')).toBe('sidebar')
  })

  it('requires a name, like the other collections', () => {
    const name = fields.find((f) => 'name' in f && f.name === 'name')
    expect(name && 'required' in name && name.required).toBe(true)
  })

  it('puts status and dates in the sidebar', () => {
    for (const name of ['status', 'scheduledAt', 'sentAt']) {
      expect(position(name)).toBe('sidebar')
    }
  })

  it('shows Content, Settings, Preview and Metrics tabs, with sender and recipients in Settings', () => {
    expect(tabs.map((tab) => tab.label)).toEqual(['Content', 'Settings', 'Preview', 'Metrics'])
    expect(named(tabs[0]?.fields ?? [])).toEqual(['subject', 'previewText', 'content'])
    expect(named(tabs[1]?.fields ?? [])).toEqual([
      'fromName',
      'fromAddress',
      'replyTo',
      'to',
      'tags',
    ])
  })
})

describe('renamed collections', () => {
  // Payload rejects relationships and joins that point at a missing collection,
  // so a hardcoded default slug anywhere in the collection configs fails here.
  it('builds a config whose relationships and joins all resolve', async () => {
    const config = await buildConfig({
      collections: [{ slug: 'users', auth: true, fields: [] }],
      db: sqliteAdapter({ client: { url: 'file::memory:' } }),
      editor: lexicalEditor(),
      plugins: [mobilizehubPlugin(renamed)],
      secret: 'test-secret',
    })

    const slugs = config.collections.map((c) => c.slug)

    expect(slugs).toEqual(expect.arrayContaining(Object.values(getCollectionSlugs(renamed))))
    expect(slugs).not.toContain('contacts')
  })

  it('send-broadcasts queries the renamed collections', async () => {
    const { calls, payload } = recordingPayload(() => ({ docs: [] }))

    const task = createSendBroadcastsTask(renamed)
    await (task.handler as (args: unknown) => Promise<unknown>)({ req: { payload } })

    // Once for due scheduled broadcasts, once for the next one sending.
    expect(calls).toEqual(['mh-broadcasts', 'mh-broadcasts'])
  })

  it('unsubscribe reads and updates the renamed collections', async () => {
    const { calls, payload } = recordingPayload((collection, op) => {
      if (collection === 'emailUnsubscribeTokens') {
        return { emailId: 1 }
      }
      if (op === 'findByID') {
        return { id: 7, contact: 7, emailOptIn: true, to: 'person@example.com' }
      }
      return {}
    })

    const handler = unsubscribeHandler(renamed)
    const response = await handler({
      json: () => Promise.resolve({ token: generateUnsubscribeToken({ tokenId: 'token-1' }) }),
      payload,
    } as unknown as PayloadRequest)

    expect(response.status).toBe(200)
    expect(calls).toEqual([
      'emailUnsubscribeTokens',
      'mh-emails',
      'mh-contacts',
      'mh-contacts',
      'mh-emails',
    ])
  })

  it('the metrics card queries the slugs it is given', async () => {
    const { calls, payload } = recordingPayload(() => ({
      docs: [{ meta: { contactsCount: 0 } }],
      totalDocs: 1,
    }))

    await MetricsCards({
      broadcastsSlug: 'mh-broadcasts',
      data: { id: 1 },
      emailsSlug: 'mh-emails',
      payload: payload as never,
    })

    expect(calls).toEqual(['mh-broadcasts', ...Array(9).fill('mh-emails')])
    expect(calls.some((slug) => defaultSlugs.includes(slug as never))).toBe(false)
  })
})
