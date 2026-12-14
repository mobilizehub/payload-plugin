import type { Payload } from 'payload'

import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, createPayloadRequest, getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { EmailMessage, MobilizehubPluginConfig } from '../types/index.js'

import { mobilizehubPlugin } from '../index.js'
import { createSendBroadcastsTask } from './sendBroadcastsTask.js'

process.env.PAYLOAD_SECRET = 'test-secret'

const sent: EmailMessage[] = []

const pluginConfig = {
  broadcastConfig: { batchSize: 2 },
  email: () => ({
    name: 'recording',
    defaultFromAddress: 'dev@example.com',
    defaultFromName: 'Dev',
    render: ({ html }: EmailMessage) => html,
    sendEmail: (message: EmailMessage) => {
      sent.push(message)
      return Promise.resolve({ providerId: `sent-${sent.length}` })
    },
  }),
} as unknown as MobilizehubPluginConfig

const content = {
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [
          { type: 'text', detail: 0, format: 0, mode: 'normal', style: '', text: 'Hi', version: 1 },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
}

// A database whose IDs are UUID strings, so nothing may assume numeric IDs.
describe('broadcasts with UUID IDs', () => {
  let payload: Payload

  beforeAll(async () => {
    const config = await buildConfig({
      collections: [{ slug: 'users', auth: true, fields: [] }],
      db: sqliteAdapter({ client: { url: 'file::memory:' }, idType: 'uuid' }),
      editor: lexicalEditor(),
      plugins: [mobilizehubPlugin(pluginConfig)],
      secret: 'test-secret',
    })

    payload = await getPayload({ config, key: 'uuid-broadcast-spec' })
  })

  afterAll(async () => {
    await payload?.destroy()
  })

  it('pages through contacts and sends one email to each', async () => {
    const contacts = await Promise.all(
      ['ana', 'ben', 'cal'].map((name) =>
        payload.create({
          collection: 'contacts',
          data: { email: `${name}@example.com`, emailOptIn: true },
          overrideAccess: true,
        }),
      ),
    )

    expect(typeof contacts[0].id).toBe('string')

    const broadcast = await payload.create({
      collection: 'broadcasts',
      data: {
        name: 'UUID broadcast',
        content,
        fromAddress: 'dev@example.com',
        fromName: 'Dev',
        subject: 'Hello',
        to: 'all',
      },
      overrideAccess: true,
    })

    await payload.update({
      id: broadcast.id,
      collection: 'broadcasts',
      data: {
        meta: { contactsCount: 3, lastProcessedContactId: null, processedCount: 0 },
        status: 'sending',
      },
      overrideAccess: true,
    })

    const runTask = createSendBroadcastsTask(pluginConfig).handler as (
      args: unknown,
    ) => Promise<{ output: { success: boolean } }>

    // Two batches of two, then a run that finds no more contacts.
    for (let run = 0; run < 3; run++) {
      const result = await runTask({
        req: await createPayloadRequest({ payload, req: {}, user: null }),
      })
      expect(result.output.success).toBe(true)
    }

    const updated = await payload.findByID({
      id: broadcast.id,
      collection: 'broadcasts',
      overrideAccess: true,
    })

    expect(updated.status).toBe('sent')
    expect(updated.meta?.processedCount).toBe(3)

    await payload.jobs.run({ overrideAccess: true, queue: 'send-emails' })

    expect(sent.map((message) => message.to).sort()).toEqual([
      'ana@example.com',
      'ben@example.com',
      'cal@example.com',
    ])
  })
})
