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
import { generateEmailsCollection } from './emails/generateEmailsCollection.js'
import { generateFormSubmissionsCollection } from './form-submissions/generateFormSubmissionsCollection.js'
import { generateTagsCollection } from './tags/generateTagsCollection.js'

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
  email: () => email,
  emailsOverrides: { slug: 'mh-emails' },
  formsOverrides: { slug: 'mh-forms' },
  formSubmissionsOverrides: { slug: 'mh-form-submissions' },
  lettersOverrides: { slug: 'mh-letters' },
  letterSubmissionsOverrides: { slug: 'mh-letter-submissions' },
  petitionSignaturesOverrides: { slug: 'mh-petition-signatures' },
  petitionsOverrides: { slug: 'mh-petitions' },
  tagsOverrides: { slug: 'mh-tags' },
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
      tagsOverrides: { admin: { hidden: false } },
    } as unknown as MobilizehubPluginConfig

    expect(generateTagsCollection(config).admin?.hidden).toBe(false)
    expect(generateFormSubmissionsCollection(config).admin?.hidden).toBe(false)
    expect(generateTagsCollection({}).admin?.hidden).toBe(true)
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

  it('puts status, sender and audience in the sidebar', () => {
    for (const name of [
      'status',
      'scheduledAt',
      'sentAt',
      'fromName',
      'fromAddress',
      'replyTo',
      'to',
      'tags',
    ]) {
      expect(position(name)).toBe('sidebar')
    }
  })

  it('shows Content, Preview and Metrics tabs, with the email in Content', () => {
    expect(tabs.map((tab) => tab.label)).toEqual(['Content', 'Preview', 'Metrics'])
    expect(named(tabs[0]?.fields ?? [])).toEqual(['subject', 'previewText', 'content'])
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
