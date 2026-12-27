import type { CollectionAfterChangeHook, Field, TabsField } from 'payload'

import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { describe, expect, it } from 'vitest'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { createContentCollection } from '../collections/createContentCollection.js'
import { generateFormsCollection } from '../collections/forms/generateFormsCollection.js'
import { generateLetterSubmissionsCollection } from '../collections/letter-submissions/generateLetterSubmissionsCollection.js'
import { isValidRedirectURL } from '../fields/confirmation.js'
import { mobilizehubPlugin } from '../index.js'
import { buildConfirmation } from './createSubmissionHandler.js'

process.env.PAYLOAD_SECRET = 'test-secret'

const email = {
  name: 'test',
  defaultFromAddress: 'dev@example.com',
  defaultFromName: 'Dev',
  render: () => '',
  sendEmail: () => Promise.resolve(),
}

const pluginConfig = { email: () => email } as unknown as MobilizehubPluginConfig

const named = (fields: Field[]) => fields.flatMap((field) => ('name' in field ? [field.name] : []))

const tabsOf = (fields: Field[]) =>
  fields.find((field): field is TabsField => field.type === 'tabs')

const fieldNamed = (fields: Field[], name: string) =>
  fields.find((field) => 'name' in field && field.name === name)

describe('createContentCollection', () => {
  const collection = createContentCollection({
    slug: 'pages',
    contentFields: [{ name: 'body', type: 'richText' }],
    sidebarFields: [{ name: 'author', type: 'text' }],
    tabs: [{ fields: [{ name: 'metaTitle', type: 'text' }], label: 'SEO' }],
  })

  it('keeps name, status, slug and publishedAt at the top level', () => {
    expect(named(collection.fields)).toEqual(['name', 'status', 'slug', 'publishedAt', 'author'])
  })

  it('puts name, status, slug, publishedAt and sidebarFields in the sidebar', () => {
    for (const name of ['name', 'status', 'slug', 'publishedAt', 'author']) {
      const field = fieldNamed(collection.fields, name)
      expect(field && 'admin' in field ? field.admin?.position : undefined).toBe('sidebar')
    }
  })

  it('shows a Content tab, then the extra tabs', () => {
    expect(tabsOf(collection.fields)?.tabs.map((tab) => tab.label)).toEqual(['Content', 'SEO'])
  })

  it('hides drafts from people who are not logged in', () => {
    const read = collection.access?.read

    expect(read?.({ req: { user: null } } as never)).toEqual({ status: { equals: 'published' } })
    expect(read?.({ req: { user: { id: 1 } } } as never)).toBe(true)
  })

  it('turns hierarchy off unless asked', () => {
    expect(collection.hierarchy).toBe(false)
    expect(
      createContentCollection({ slug: 'pages', contentFields: [], hierarchy: true }).hierarchy,
    ).toBe(true)
  })
})

describe('redirects', () => {
  it('has a URL field and no reference relationship', () => {
    const formTab = tabsOf(generateFormsCollection(pluginConfig).fields)?.tabs.find(
      (tab) => tab.label === 'Form',
    )
    const names = named(formTab?.fields ?? [])

    expect(names).toContain('url')
    expect(names).not.toContain('reference')
    expect(names).not.toContain('type')
  })

  it('redirects to the URL', () => {
    expect(
      buildConfirmation({ id: 1, confirmationType: 'redirect', url: '/thank-you' }, 'Thanks'),
    ).toEqual({ type: 'redirect', redirect: '/thank-you' })
  })

  it('falls back to the message when a redirect has no URL', () => {
    expect(buildConfirmation({ id: 1, confirmationType: 'redirect' }, 'Thanks')).toEqual({
      type: 'message',
      message: 'Thanks',
    })
  })

  it('accepts site paths and http(s) URLs only', () => {
    expect(isValidRedirectURL('/thank-you')).toBe(true)
    expect(isValidRedirectURL('https://example.com/donate')).toBe(true)
    expect(isValidRedirectURL('//evil.example.com')).toBe(false)
    expect(isValidRedirectURL('javascript:alert(1)')).toBe(false)
    expect(isValidRedirectURL('thank-you')).toBe(false)
  })
})

describe('submission collections', () => {
  it('keeps letter delivery, the membership and the autoresponse when overrides add afterChange hooks', () => {
    const custom: CollectionAfterChangeHook = ({ doc }) => doc

    const collection = generateLetterSubmissionsCollection({
      ...pluginConfig,
      letterSubmissionsOverrides: { hooks: { afterChange: [custom] } },
    })

    expect(collection.hooks?.afterChange).toHaveLength(4)
    expect(collection.hooks?.afterChange?.[3]).toBe(custom)
    expect(collection.hooks?.beforeChange).toHaveLength(1)
  })
})

describe('turning off petitions and letters', () => {
  const build = (options: Partial<MobilizehubPluginConfig>) =>
    buildConfig({
      collections: [{ slug: 'users', auth: true, fields: [] }],
      db: sqliteAdapter({ client: { url: 'file::memory:' } }),
      editor: lexicalEditor(),
      plugins: [mobilizehubPlugin({ ...pluginConfig, ...options })],
      secret: 'test-secret',
    })

  it('includes petitions and letters by default', async () => {
    const config = await build({})
    const slugs = config.collections.map((c) => c.slug)

    expect(slugs).toEqual(
      expect.arrayContaining(['petitions', 'petitionSignatures', 'letters', 'letterSubmissions']),
    )
  })

  it('leaves out their collections, endpoints and the emails link', async () => {
    const config = await build({ letters: false, petitions: false })
    const slugs = config.collections.map((c) => c.slug)
    const paths = config.endpoints.map((e) => e.path)
    const emails = config.collections.find((c) => c.slug === 'emails')

    for (const slug of ['petitions', 'petitionSignatures', 'letters', 'letterSubmissions']) {
      expect(slugs).not.toContain(slug)
    }
    expect(paths).not.toContain('/petitions.createSignature')
    expect(paths).not.toContain('/letters.createSubmission')
    expect(paths).toContain('/forms.createSubmission')
    expect(named(emails?.fields ?? [])).not.toContain('letterSubmission')
  })

  it('limits the autoresponse task to the actions that are turned on', async () => {
    const actionOptions = async (options: Partial<MobilizehubPluginConfig>) => {
      const config = await build(options)
      const task = config.jobs?.tasks?.find((t) => t.slug === 'send-autoresponse')
      const action = task?.inputSchema?.find((f) => 'name' in f && f.name === 'action')

      return action && 'options' in action ? action.options : undefined
    }

    expect(await actionOptions({})).toEqual(['forms', 'petitions', 'letters'])
    expect(await actionOptions({ letters: false, petitions: false })).toEqual(['forms'])
  })
})
