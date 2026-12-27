import type { Payload, SanitizedConfig } from 'payload'
import type Stripe from 'stripe'

import configPromise from '@payload-config'
import { createPayloadRequest, getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { PaymentsPluginConfig } from '../src/payments/config.js'
import type { EmailMessage, MobilizehubPluginConfig } from '../src/types/index.js'

import { MetricsCards } from '../src/components/broadcast-metrics-card.js'
import {
  broadcastAudienceHandler,
  broadcastPreviewHandler,
  cancelBroadcastHandler,
} from '../src/endpoints/broadcastAdminHandlers.js'
import { formSubmissionHandler } from '../src/endpoints/formSubmissionHandler.js'
import { letterSubmissionHandler } from '../src/endpoints/letterSubmissionHandler.js'
import { petitionSignatureHandler } from '../src/endpoints/petitionSignatureHandler.js'
import { sendBroadcastHandler } from '../src/endpoints/sendBroadcastHandler.js'
import { stripeWebhookHandler } from '../src/endpoints/stripeWebhookHandler.js'
import { unsubscribeHandler } from '../src/endpoints/unsubscribeHandler.js'
import { getStripe } from '../src/payments/stripe/client.js'
import { createSendBroadcastsTask } from '../src/tasks/sendBroadcastsTask.js'
import { createSendEmailTask } from '../src/tasks/sendEmailTask.js'
import { generateUnsubscribeToken } from '../src/utils/unsubscribe-token.js'
import { sentEmails } from './helpers/recordingEmailAdapter.js'
import { signedStripeRequest, stripeEvent } from './helpers/stripeEvents.js'

let payload: Payload
let config: SanitizedConfig

const lexicalContent = {
  root: {
    type: 'root' as const,
    children: [
      {
        type: 'paragraph' as const,
        children: [
          {
            type: 'text' as const,
            detail: 0,
            format: 0,
            mode: 'normal' as const,
            style: '',
            text: 'Hello',
            version: 1,
          },
        ],
        direction: null,
        format: '' as const,
        indent: 0,
        textFormat: 0,
        textStyle: '',
        version: 1,
      },
    ],
    direction: null,
    format: '' as const,
    indent: 0,
    version: 1,
  },
}

afterAll(async () => {
  if (payload?.db?.destroy) {
    await payload.db.destroy()
  }
})

beforeAll(async () => {
  config = await configPromise
  payload = await getPayload({
    config,
  })
})

describe('Plugin integration tests', () => {
  it.todo('should add integration tests')

  describe('createContentCollection utility', () => {
    it('registers a pages collection created with createContentCollection', () => {
      const slugs = config.collections.map((collection) => collection.slug)

      expect(slugs).toContain('pages')
      expect(slugs).not.toContain('posts')
      expect(slugs).not.toContain('authors')
    })

    it('creates a page with name, slug, and status fields', async () => {
      // The slug is unique and the test database outlives the run, so the slug
      // has to be new every time.
      const slug = `home-${Date.now()}`

      const page = await payload.create({
        collection: 'pages',
        data: {
          name: 'Home',
          slug,
          blocks: [],
          status: 'published',
        },
        overrideAccess: true,
      })

      expect(page.name).toBe('Home')
      expect(page.slug).toBe(slug)
      expect(page.status).toBe('published')
    })
  })

  describe('send-email task idempotency', () => {
    it('sends once and creates one row when the task runs twice', async () => {
      const sent: EmailMessage[] = []

      const broadcast = await payload.create({
        collection: 'broadcasts',
        data: {
          name: 'Idempotency broadcast',
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          previewText: 'Peek inside',
          replyTo: 'inbox@mobilizehub.com',
          status: 'draft',
          subject: 'Idempotency check',
          to: 'all',
        },
        overrideAccess: true,
      })

      const contact = await payload.create({
        collection: 'contacts',
        data: {
          email: `idempotency-${Date.now()}@example.com`,
          emailOptIn: true,
          firstName: 'Ida',
          lastName: 'Potent',
        },
        overrideAccess: true,
      })

      const pluginConfig = {
        email: () => ({
          name: 'recording-adapter',
          defaultFromAddress: 'dev@mobilizehub.com',
          defaultFromName: 'Dev',
          render: ({ html }: EmailMessage) => html,
          sendEmail: (message: EmailMessage) => {
            sent.push(message)
            return Promise.resolve({ providerId: `provider-${sent.length}` })
          },
        }),
      } as unknown as MobilizehubPluginConfig

      const task = createSendEmailTask(pluginConfig)
      const run = () =>
        (task.handler as (args: unknown) => Promise<{ output: { success: boolean } }>)({
          input: { broadcastId: broadcast.id, contactId: contact.id },
          req: { payload },
        })

      await run()
      await run()

      const { docs } = await payload.find({
        collection: 'emails',
        overrideAccess: true,
        where: {
          and: [{ broadcast: { equals: broadcast.id } }, { contact: { equals: contact.id } }],
        },
      })

      // dev/payload-types.ts predates these fields; regenerate with `pnpm generate:types`.
      const [email] = docs as ((typeof docs)[number] & {
        idempotencyKey?: string
        replyTo?: string
        unsubscribeTokenId?: string
      })[]

      expect(docs).toHaveLength(1)
      expect(sent).toHaveLength(1)
      expect(email.idempotencyKey).toEqual(expect.any(String))
      expect(sent[0].idempotencyKey).toBe(email.idempotencyKey)
      expect(email.status).toBe('sent')

      // Retries depend on this coming from the row, not the live broadcast.
      expect(email.replyTo).toBe('inbox@mobilizehub.com')
      expect(sent[0].replyTo).toBe('inbox@mobilizehub.com')

      const token = await payload.findByID({
        id: email.unsubscribeTokenId!,
        collection: 'emailUnsubscribeTokens',
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
      })

      expect(token?.emailId).toBe(email.id)
    })

    it('rejects a second email row for the same broadcast and contact', async () => {
      const broadcast = await payload.create({
        collection: 'broadcasts',
        data: {
          name: 'Duplicate broadcast',
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          status: 'draft',
          subject: 'Duplicate check',
          to: 'all',
        },
        overrideAccess: true,
      })

      const contact = await payload.create({
        collection: 'contacts',
        data: {
          email: `duplicate-${Date.now()}@example.com`,
          emailOptIn: true,
          firstName: 'Dupe',
          lastName: 'Check',
        },
        overrideAccess: true,
      })

      const data = {
        broadcast: broadcast.id,
        contact: contact.id,
        from: 'dev@mobilizehub.com',
        html: '<p>body</p>',
        status: 'queued' as const,
        subject: 'Duplicate check',
        to: contact.email,
      }

      await payload.create({ collection: 'emails', data, overrideAccess: true })

      await expect(
        payload.create({ collection: 'emails', data, overrideAccess: true }),
      ).rejects.toThrow()
    })
  })

  describe('letter submissions', () => {
    it('sends the letter to the target and tags the contact', async () => {
      const suffix = Date.now()
      const contactEmail = `contact-${suffix}@example.com`

      const tag = await payload.create({
        collection: 'tags',
        data: { name: `Letter writers ${suffix}` },
        overrideAccess: true,
      })

      const letter = await payload.create({
        collection: 'letters',
        data: {
          name: `Letter ${suffix}`,
          slug: `letter-${suffix}`,
          body: 'Dear Joe Smith,\n\nPlease take action.',
          contactFields: [
            { blockType: 'email', label: 'Email', required: true },
            { blockType: 'firstName', label: 'First Name', required: true },
            { blockType: 'lastName', label: 'Last Name', required: false },
          ],
          editable: true,
          email: `joe-smith-${suffix}@example.com`,
          status: 'published',
          subject: 'Please take action',
          tags: [tag.id],
          target: 'Joe Smith',
        },
        overrideAccess: true,
      })

      const before = sentEmails.length

      const handler = letterSubmissionHandler({} as MobilizehubPluginConfig)
      const response = await handler({
        json: () =>
          Promise.resolve({
            body: 'Dear Joe Smith,\n\nPlease take action. I am writing in my own words.',
            data: { email: contactEmail, firstName: 'Jane', lastName: 'Doe' },
            letterId: letter.id,
          }),
        payload,
      } as unknown as Parameters<typeof handler>[0])

      expect(response.status).toBe(201)

      const { docs: submissions } = await payload.find({
        collection: 'letterSubmissions',
        overrideAccess: true,
        where: { letter: { equals: letter.id } },
      })

      expect(submissions).toHaveLength(1)
      expect(submissions[0].edited).toBe(true)
      expect(submissions[0].body).toContain('in my own words')

      const { docs: emails } = await payload.find({
        collection: 'emails',
        overrideAccess: true,
        where: { letterSubmission: { equals: submissions[0].id } },
      })

      expect(emails).toHaveLength(1)
      expect(emails[0].to).toBe(`joe-smith-${suffix}@example.com`)
      expect(emails[0].subject).toBe('Please take action')
      // The contact's address belongs in Reply-To, never in From.
      expect(emails[0].replyTo).toBe(contactEmail)
      expect(emails[0].from).not.toContain(contactEmail)

      // The submission holds the delivery record, so bounces are traceable.
      const linkedEmail = submissions[0].email

      expect(typeof linkedEmail === 'object' ? linkedEmail?.id : linkedEmail).toBe(emails[0].id)

      const sent = sentEmails.slice(before)

      expect(sent).toHaveLength(1)
      expect(sent[0].to).toBe(`joe-smith-${suffix}@example.com`)
      expect(sent[0].replyTo).toBe(contactEmail)
      expect(sent[0].html).toContain('Dear Joe Smith,')
      expect(sent[0].html).toContain('in my own words')
      expect(sent[0].html).toContain('Jane Doe')

      const { docs: contacts } = await payload.find({
        collection: 'contacts',
        overrideAccess: true,
        where: { email: { equals: contactEmail } },
      })

      expect(contacts).toHaveLength(1)
      expect(contacts[0].firstName).toBe('Jane')
      expect(contacts[0].tags?.map((t) => (typeof t === 'object' ? t.id : t))).toContain(tag.id)
    })
  })

  describe('unsubscribe endpoint', () => {
    it('opts the contact out when given a valid token', async () => {
      const contact = await payload.create({
        collection: 'contacts',
        data: {
          email: `unsubscribe-${Date.now()}@example.com`,
          emailOptIn: true,
          firstName: 'Una',
          lastName: 'Subscribe',
        },
        overrideAccess: true,
      })

      const email = await payload.create({
        collection: 'emails',
        data: {
          contact: contact.id,
          from: 'dev@mobilizehub.com',
          html: '<p>body</p>',
          status: 'sent',
          subject: 'Unsubscribe check',
          to: contact.email,
        },
        overrideAccess: true,
      })

      const tokenId = crypto.randomUUID()

      await payload.create({
        collection: 'emailUnsubscribeTokens',
        data: { id: tokenId, emailId: email.id },
        overrideAccess: true,
      })

      const handler = unsubscribeHandler({})
      const response = await handler({
        json: () => Promise.resolve({ token: generateUnsubscribeToken({ tokenId }) }),
        payload,
      } as unknown as Parameters<typeof handler>[0])

      expect(response.status).toBe(200)

      const updated = await payload.findByID({
        id: contact.id,
        collection: 'contacts',
        overrideAccess: true,
      })

      expect(updated.emailOptIn).toBe(false)
    })

    it("uses an old link, finds the email's contact after an address change, and records it", async () => {
      const suffix = Date.now()

      const contact = await payload.create({
        collection: 'contacts',
        data: { email: `moved-${suffix}@example.com`, emailOptIn: true },
        overrideAccess: true,
      })

      const email = await payload.create({
        collection: 'emails',
        data: {
          contact: contact.id,
          from: 'dev@mobilizehub.com',
          html: '<p>body</p>',
          status: 'delivered',
          subject: 'Old newsletter',
          to: `old-address-${suffix}@example.com`,
        },
        overrideAccess: true,
      })

      const tokenId = crypto.randomUUID()

      await payload.create({
        collection: 'emailUnsubscribeTokens',
        data: { id: tokenId, emailId: email.id },
        overrideAccess: true,
      })

      // A link from an email sent a year ago.
      const realNow = Date.now
      Date.now = () => realNow() - 365 * 24 * 60 * 60 * 1000
      const token = generateUnsubscribeToken({ tokenId })
      Date.now = realNow

      const response = await unsubscribeHandler({})(
        await createPayloadRequest({
          payload,
          req: { json: () => Promise.resolve({ token }) },
          user: null,
        }),
      )

      expect(response.status).toBe(200)

      const updatedContact = await payload.findByID({
        id: contact.id,
        collection: 'contacts',
        overrideAccess: true,
      })
      const updatedEmail = await payload.findByID({
        id: email.id,
        collection: 'emails',
        overrideAccess: true,
      })

      expect(updatedContact.emailOptIn).toBe(false)
      expect(updatedEmail.status).toBe('unsubscribed')
      expect(updatedEmail.activity?.map((entry) => entry.type)).toEqual(['unsubscribed'])
    })
  })

  describe('broadcast drafts', () => {
    const createDraft = () =>
      payload.create({
        collection: 'broadcasts',
        data: {
          name: `Access broadcast ${Date.now()}`,
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          subject: 'Original subject',
        },
        overrideAccess: true,
      })

    it('rejects edits from a logged-out request', async () => {
      const broadcast = await createDraft()

      await expect(
        payload.update({
          id: broadcast.id,
          collection: 'broadcasts',
          data: { subject: 'Changed by a stranger' },
          overrideAccess: false,
          user: null,
        }),
      ).rejects.toThrow()

      const unchanged = await payload.findByID({
        id: broadcast.id,
        collection: 'broadcasts',
        overrideAccess: true,
      })

      expect(unchanged.subject).toBe('Original subject')
    })

    it('lets a logged-in user edit a draft', async () => {
      const broadcast = await createDraft()
      const {
        docs: [user],
      } = await payload.find({ collection: 'users', limit: 1, overrideAccess: true })

      const updated = await payload.update({
        id: broadcast.id,
        collection: 'broadcasts',
        data: { subject: 'Changed by an editor' },
        overrideAccess: false,
        user,
      })

      expect(updated.subject).toBe('Changed by an editor')
    })
  })

  describe('broadcast sending from the admin', () => {
    const recordingEmail = (sent: EmailMessage[]) =>
      (() => ({
        name: 'recording-adapter',
        defaultFromAddress: 'dev@mobilizehub.com',
        defaultFromName: 'Dev',
        render: ({ html, subject }: EmailMessage) => `<h1>${subject}</h1>${html}`,
        sendEmail: (message: EmailMessage) => {
          sent.push(message)
          return Promise.resolve({ providerId: `provider-${sent.length}` })
        },
      })) as unknown as MobilizehubPluginConfig['email']

    const editorRequest = async (json: unknown) => {
      const {
        docs: [user],
      } = await payload.find({ collection: 'users', limit: 1, overrideAccess: true })

      return createPayloadRequest({
        payload,
        req: { json: () => Promise.resolve(json) },
        user,
      })
    }

    const call = async (handler: ReturnType<typeof sendBroadcastHandler>, json: unknown) => {
      const response = await handler(await editorRequest(json))
      return {
        body: (await response.json()) as { data?: Record<string, unknown>; error?: { message: string } },
        status: response.status,
      }
    }

    const createTaggedBroadcast = async (contacts: number) => {
      const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

      const tag = await payload.create({
        collection: 'tags',
        data: { name: `Admin tag ${suffix}` },
        overrideAccess: true,
      })

      for (let i = 0; i < contacts; i++) {
        await payload.create({
          collection: 'contacts',
          data: {
            email: `admin-${suffix}-${i}@example.com`,
            emailOptIn: true,
            firstName: 'Ada',
            tags: [tag.id],
          },
          overrideAccess: true,
        })
      }

      // Opted out, so outside the audience.
      await payload.create({
        collection: 'contacts',
        data: {
          email: `admin-${suffix}-out@example.com`,
          emailOptIn: false,
          firstName: 'Otto',
          tags: [tag.id],
        },
        overrideAccess: true,
      })

      return payload.create({
        collection: 'broadcasts',
        data: {
          name: `Admin broadcast ${suffix}`,
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          subject: `Admin check ${suffix}`,
          tags: [tag.id],
          to: 'tags',
        },
        overrideAccess: true,
      })
    }

    const findBroadcast = (id: number | string) =>
      payload.findByID({ id, collection: 'broadcasts', overrideAccess: true })

    it('counts the audience of opted-in contacts with the tags', async () => {
      const broadcast = await createTaggedBroadcast(2)

      const { body, status } = await call(broadcastAudienceHandler({}), {
        broadcastId: broadcast.id,
      })

      expect(status).toBe(200)
      expect(body.data?.count).toBe(2)
    })

    it('rejects admin endpoints without a logged-in user', async () => {
      const broadcast = await createTaggedBroadcast(1)
      const request = await createPayloadRequest({
        payload,
        req: { json: () => Promise.resolve({ broadcastId: broadcast.id }) },
        user: null,
      })

      const response = await broadcastAudienceHandler({})(request)
      expect(response.status).toBe(401)
    })

    it('sends now, recording the audience size', async () => {
      const broadcast = await createTaggedBroadcast(2)

      const { body, status } = await call(sendBroadcastHandler({}), { broadcastId: broadcast.id })

      expect(status).toBe(200)
      expect(body.data?.contactsCount).toBe(2)

      const updated = await findBroadcast(broadcast.id)
      expect(updated.status).toBe('sending')
      expect(updated.meta?.contactsCount).toBe(2)

      // Tidy up so later tests' send-broadcasts runs pick their own broadcast.
      await call(cancelBroadcastHandler({}), { broadcastId: broadcast.id })
    })

    it('schedules a broadcast, then the job starts it once due and records sentAt', async () => {
      const broadcast = await createTaggedBroadcast(1)
      const later = new Date(Date.now() + 60 * 60 * 1000).toISOString()

      const { status } = await call(sendBroadcastHandler({}), {
        broadcastId: broadcast.id,
        scheduledAt: later,
      })

      expect(status).toBe(200)
      let updated = await findBroadcast(broadcast.id)
      expect(updated.status).toBe('scheduled')
      expect(new Date(updated.scheduledAt as string).toISOString()).toBe(later)

      // A second send while scheduled is refused.
      const again = await call(sendBroadcastHandler({}), { broadcastId: broadcast.id })
      expect(again.status).toBe(400)

      // Not due yet, so the job leaves it scheduled.
      const runTask = createSendBroadcastsTask({} as MobilizehubPluginConfig).handler as (
        args: unknown,
      ) => Promise<unknown>
      await runTask({ req: await editorRequest(undefined) })
      expect((await findBroadcast(broadcast.id)).status).toBe('scheduled')

      // Make it due.
      await payload.update({
        id: broadcast.id,
        collection: 'broadcasts',
        data: { scheduledAt: new Date(Date.now() - 1000).toISOString() },
        overrideAccess: true,
      })

      for (let run = 0; run < 20 && updated.status !== 'sent'; run++) {
        await runTask({ req: await editorRequest(undefined) })
        updated = await findBroadcast(broadcast.id)
      }

      expect(updated.status).toBe('sent')
      expect(updated.scheduledAt).toBeFalsy()
      expect(updated.sentAt).toBeTruthy()
      expect(updated.meta?.processedCount).toBe(1)
    })

    it('unschedules a scheduled broadcast back to draft', async () => {
      const broadcast = await createTaggedBroadcast(1)

      await call(sendBroadcastHandler({}), {
        broadcastId: broadcast.id,
        scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      })

      const { body, status } = await call(cancelBroadcastHandler({}), {
        broadcastId: broadcast.id,
      })

      expect(status).toBe(200)
      expect(body.data?.status).toBe('draft')

      const updated = await findBroadcast(broadcast.id)
      expect(updated.status).toBe('draft')
      expect(updated.scheduledAt).toBeFalsy()
    })

    it('cancelling a sending broadcast stops emails that have not gone out', async () => {
      const broadcast = await createTaggedBroadcast(1)
      const sent: EmailMessage[] = []

      await call(sendBroadcastHandler({}), { broadcastId: broadcast.id })
      const { body } = await call(cancelBroadcastHandler({}), { broadcastId: broadcast.id })
      expect(body.data?.status).toBe('cancelled')

      const contact = (
        await payload.find({
          collection: 'contacts',
          limit: 1,
          overrideAccess: true,
          where: { tags: { in: [(broadcast.tags as { id: number | string }[])[0].id] } },
        })
      ).docs[0]

      const runEmail = createSendEmailTask({ email: recordingEmail(sent) })
        .handler as (args: unknown) => Promise<{ output: { success: boolean } }>

      const result = await runEmail({
        input: { broadcastId: broadcast.id, contactId: contact.id },
        req: { payload },
      })

      expect(result.output.success).toBe(false)
      expect(sent).toHaveLength(0)

      // A draft can't be cancelled.
      const draft = await createTaggedBroadcast(0)
      const refused = await call(cancelBroadcastHandler({}), { broadcastId: draft.id })
      expect(refused.status).toBe(400)
    })

    it('previews unsaved content with the email template', async () => {
      const { body, status } = await call(
        broadcastPreviewHandler({ email: recordingEmail([]) }),
        {
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          subject: 'Preview subject',
        },
      )

      expect(status).toBe(200)
      expect(body.data?.html).toContain('<h1>Preview subject</h1>')
      expect(body.data?.html).toContain('Hello')
    })

    it('a duplicated broadcast starts as a fresh draft', async () => {
      const copy = await payload.create({
        collection: 'broadcasts',
        data: {
          name: `Duplicate ${Date.now()}`,
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          meta: { contactsCount: 5, lastProcessedContactId: '9', processedCount: 5 },
          sentAt: new Date().toISOString(),
          status: 'sent',
          subject: 'Copied',
        },
        overrideAccess: true,
      })

      expect(copy.status).toBe('draft')
      expect(copy.sentAt).toBeFalsy()
      expect(copy.meta?.processedCount).toBe(0)
      expect(copy.meta?.lastProcessedContactId).toBeFalsy()
    })
  })

  describe('slug field', () => {
    it('generates the slug from the name when none is given', async () => {
      const suffix = Date.now()

      const form = await payload.create({
        collection: 'forms',
        // The slug is deliberately left out.
        data: { name: `Spring Rally ${suffix}!` } as never,
        overrideAccess: true,
      })

      expect(form.slug).toBe(`spring-rally-${suffix}`)
    })
  })

  // Payload 4 checks access on Local API calls by default. These run with a real
  // request that has no user, as an anonymous visitor or a job runner would.
  describe('without a logged-in user', () => {
    const anonymousRequest = (json?: unknown) =>
      createPayloadRequest({
        payload,
        req: json === undefined ? {} : { json: () => Promise.resolve(json) },
        user: null,
      })

    const contactContactFields = [
      { blockType: 'email' as const, label: 'Email', required: true },
      { blockType: 'firstName' as const, label: 'First Name', required: true },
    ]

    const tagIdsOf = (tags: unknown) =>
      ((tags as ({ id: number | string } | number | string)[] | undefined) ?? []).map((t) =>
        typeof t === 'object' ? t.id : t,
      )

    it('a form submission creates a contact and applies the form tags', async () => {
      const suffix = Date.now()
      const contactEmail = `form-${suffix}@example.com`

      const tag = await payload.create({
        collection: 'tags',
        data: { name: `Form tag ${suffix}` },
        overrideAccess: true,
      })

      const form = await payload.create({
        collection: 'forms',
        data: {
          name: `Form ${suffix}`,
          slug: `form-${suffix}`,
          contactFields: contactContactFields,
          status: 'published',
          tags: [tag.id],
        },
        overrideAccess: true,
      })

      const handler = formSubmissionHandler({} as MobilizehubPluginConfig)
      const response = await handler(
        await anonymousRequest({
          data: { email: contactEmail, firstName: 'Fern' },
          formId: form.id,
        }),
      )

      expect(response.status).toBe(201)

      const { docs: contacts } = await payload.find({
        collection: 'contacts',
        overrideAccess: true,
        where: { email: { equals: contactEmail } },
      })

      expect(contacts).toHaveLength(1)
      expect(tagIdsOf(contacts[0].tags)).toContain(tag.id)

      const { docs: submissions } = await payload.find({
        collection: 'formSubmissions',
        overrideAccess: true,
        where: { form: { equals: form.id } },
      })

      expect(submissions).toHaveLength(1)

      const linked = submissions[0].contact

      expect(typeof linked === 'object' ? linked?.id : linked).toBe(contacts[0].id)
    })

    it("a form's autoresponse is sent with its reply-to address", async () => {
      const suffix = Date.now()
      const contactEmail = `autoresponse-${suffix}@example.com`

      const form = await payload.create({
        collection: 'forms',
        data: {
          name: `Autoresponse form ${suffix}`,
          slug: `autoresponse-form-${suffix}`,
          autoresponse: {
            content: lexicalContent,
            enabled: true,
            fromAddress: 'dev@mobilizehub.com',
            fromName: 'Dev',
            replyTo: 'organiser@mobilizehub.com',
            subject: 'Thanks for joining',
          },
          contactFields: contactContactFields,
          status: 'published',
        },
        overrideAccess: true,
      })

      const before = sentEmails.length
      const handler = formSubmissionHandler({} as MobilizehubPluginConfig)
      const response = await handler(
        await anonymousRequest({
          data: { email: contactEmail, firstName: 'Ash' },
          formId: form.id,
        }),
      )

      expect(response.status).toBe(201)

      // The autoresponse is queued, not sent during the request.
      expect(sentEmails.slice(before).filter((m) => m.to === contactEmail)).toHaveLength(0)

      await payload.jobs.run({ overrideAccess: true, queue: 'send-emails' })

      const sent = sentEmails.slice(before).filter((m) => m.to === contactEmail)

      expect(sent).toHaveLength(1)
      expect(sent[0].replyTo).toBe('organiser@mobilizehub.com')
    })

    it("a form set to redirect returns the form's URL", async () => {
      const suffix = Date.now()

      const form = await payload.create({
        collection: 'forms',
        data: {
          name: `Redirect form ${suffix}`,
          slug: `redirect-form-${suffix}`,
          confirmationType: 'redirect',
          contactFields: contactContactFields,
          status: 'published',
          url: '/thank-you',
        },
        overrideAccess: true,
      })

      const handler = formSubmissionHandler({} as MobilizehubPluginConfig)
      const response = await handler(
        await anonymousRequest({
          data: { email: `redirect-${suffix}@example.com`, firstName: 'Rae' },
          formId: form.id,
        }),
      )
      const body = (await response.json()) as { data: { confirmation: unknown } }

      expect(response.status).toBe(201)
      expect(body.data.confirmation).toEqual({ type: 'redirect', redirect: '/thank-you' })
    })

    it('rejects a redirect form without a safe URL', async () => {
      const create = (url?: string) =>
        payload.create({
          collection: 'forms',
          data: {
            name: `Bad redirect ${Date.now()}`,
            confirmationType: 'redirect',
            status: 'draft',
            url,
          } as never,
          overrideAccess: true,
        })

      await expect(create('javascript:alert(1)')).rejects.toThrow()
      await expect(create()).rejects.toThrow()
    })

    it('a petition signature creates a contact and applies the petition tags', async () => {
      const suffix = Date.now()
      const contactEmail = `petition-${suffix}@example.com`

      const tag = await payload.create({
        collection: 'tags',
        data: { name: `Petition tag ${suffix}` },
        overrideAccess: true,
      })

      const petition = await payload.create({
        collection: 'petitions',
        data: {
          name: `Petition ${suffix}`,
          slug: `petition-${suffix}`,
          contactFields: contactContactFields,
          status: 'published',
          tags: [tag.id],
          target: 'The Council',
        },
        overrideAccess: true,
      })

      const handler = petitionSignatureHandler({} as MobilizehubPluginConfig)
      const response = await handler(
        await anonymousRequest({
          data: { email: contactEmail, firstName: 'Pia' },
          petitionId: petition.id,
        }),
      )

      expect(response.status).toBe(201)

      const { docs: contacts } = await payload.find({
        collection: 'contacts',
        overrideAccess: true,
        where: { email: { equals: contactEmail } },
      })

      expect(contacts).toHaveLength(1)
      expect(tagIdsOf(contacts[0].tags)).toContain(tag.id)
    })

    it('the send-broadcasts job queues an email for each matching contact', async () => {
      const suffix = Date.now()

      const tag = await payload.create({
        collection: 'tags',
        data: { name: `Broadcast tag ${suffix}` },
        overrideAccess: true,
      })

      await payload.create({
        collection: 'contacts',
        data: {
          email: `broadcast-${suffix}@example.com`,
          emailOptIn: true,
          firstName: 'Bea',
          tags: [tag.id],
        },
        overrideAccess: true,
      })

      const broadcast = await payload.create({
        collection: 'broadcasts',
        data: {
          name: `Sending broadcast ${suffix}`,
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          subject: 'Broadcast check',
          tags: [tag.id],
          to: 'tags',
        },
        overrideAccess: true,
      })

      // Mirrors the send endpoint, which moves a draft to 'sending'.
      await payload.update({
        id: broadcast.id,
        collection: 'broadcasts',
        data: {
          meta: { contactsCount: 1, lastProcessedContactId: null, processedCount: 0 },
          status: 'sending',
        },
        overrideAccess: true,
      })

      const task = createSendBroadcastsTask({} as MobilizehubPluginConfig)
      const runTask = task.handler as (args: unknown) => Promise<{ output: { success: boolean } }>

      // Each run handles one batch of the oldest 'sending' broadcast, and the test
      // database persists between runs, so keep running until this broadcast is sent.
      let updated = await payload.findByID({
        id: broadcast.id,
        collection: 'broadcasts',
        overrideAccess: true,
      })

      for (let run = 0; run < 20 && updated.status !== 'sent'; run++) {
        const result = await runTask({ req: await anonymousRequest() })
        expect(result.output.success).toBe(true)

        updated = await payload.findByID({
          id: broadcast.id,
          collection: 'broadcasts',
          overrideAccess: true,
        })
      }

      expect(updated.status).toBe('sent')
      expect(updated.meta?.processedCount).toBe(1)
    })

    it('the broadcast metrics card renders counts', async () => {
      const broadcast = await payload.create({
        collection: 'broadcasts',
        data: {
          name: `Metrics broadcast ${Date.now()}`,
          content: lexicalContent,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          subject: 'Metrics check',
        },
        overrideAccess: true,
      })

      // Rendered by Payload with `payload` but no user.
      const card = await MetricsCards({
        broadcastsSlug: 'broadcasts',
        data: { id: broadcast.id },
        emailsSlug: 'emails',
        payload,
      })

      expect(card).not.toBeNull()
    })
  })
})

describe('transactions', () => {
  const staff = async () => {
    const {
      docs: [user],
    } = await payload.find({ collection: 'users', limit: 1, overrideAccess: true })

    return user
  }

  const createContact = () =>
    payload.create({
      collection: 'contacts',
      data: { email: `payer-${Date.now()}-${Math.random()}@example.com` },
      overrideAccess: true,
    })

  it('the plugin records a payment, and it shows on the contact', async () => {
    const contact = await createContact()
    const paymentIntent = `pi_test_${Date.now()}`

    const transaction = await payload.create({
      collection: 'transactions',
      data: {
        amount: 2500,
        contact: contact.id,
        currency: 'NZD',
        stripePaymentIntentId: paymentIntent,
      },
      overrideAccess: true,
    })

    expect(transaction).toMatchObject({
      frequency: 'one-off',
      source: 'stripe',
      status: 'succeeded',
    })

    const withPayments = await payload.findByID({
      id: contact.id,
      collection: 'contacts',
      overrideAccess: true,
    })

    expect(withPayments.transactions?.docs?.map((t) => (typeof t === 'object' ? t.id : t))).toEqual(
      [transaction.id],
    )
  })

  it('fetches the currency whenever an amount is selected, as the admin list does', async () => {
    const transaction = await payload.create({
      collection: 'transactions',
      data: { amount: 1500, currency: 'NZD' },
      overrideAccess: true,
    })

    const found = await payload.findByID({
      id: transaction.id,
      collection: 'transactions',
      overrideAccess: true,
      select: { amount: true },
    })

    expect(found).toMatchObject({ amount: 1500, currency: 'NZD' })
  })

  it('staff cannot set a contact\'s Stripe customer', async () => {
    const contact = await createContact()

    await payload.update({
      id: contact.id,
      collection: 'contacts',
      data: { stripeCustomerId: 'cus_forged' },
      overrideAccess: false,
      user: await staff(),
    })

    const after = await payload.findByID({ id: contact.id, collection: 'contacts', overrideAccess: true })

    expect(after.stripeCustomerId).toBeFalsy()
  })

  it('refuses a second transaction for the same PaymentIntent', async () => {
    const paymentIntent = `pi_test_dup_${Date.now()}`
    const data = { amount: 1000, currency: 'NZD', stripePaymentIntentId: paymentIntent }

    await payload.create({ collection: 'transactions', data, overrideAccess: true })

    await expect(
      payload.create({ collection: 'transactions', data, overrideAccess: true }),
    ).rejects.toThrow()
  })

  it('staff can read transactions but not create, edit or delete them', async () => {
    const user = await staff()
    const transaction = await payload.create({
      collection: 'transactions',
      data: { amount: 500, currency: 'NZD' },
      overrideAccess: true,
    })

    await expect(
      payload.findByID({ id: transaction.id, collection: 'transactions', overrideAccess: false, user }),
    ).resolves.toMatchObject({ id: transaction.id })

    await expect(
      payload.create({
        collection: 'transactions',
        data: { amount: 500, currency: 'NZD' },
        overrideAccess: false,
        user,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        id: transaction.id,
        collection: 'transactions',
        data: { amount: 1 },
        overrideAccess: false,
        user,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({ id: transaction.id, collection: 'transactions', overrideAccess: false, user }),
    ).rejects.toThrow()
  })
})

describe('Stripe webhook', () => {
  const webhook = () => {
    const endpoint = config.endpoints.find(
      (e) => e.path === '/webhooks/stripe' && e.method === 'post',
    )

    if (!endpoint) {
      throw new Error('Stripe webhook endpoint is not registered')
    }

    return endpoint.handler
  }

  const succeeded = () =>
    stripeEvent('payment_intent.succeeded', { id: 'pi_test_webhook', object: 'payment_intent' })

  it('accepts a genuine event', async () => {
    const response = await webhook()(await signedStripeRequest(payload, succeeded()))

    expect(response.status).toBe(200)
  })

  it('rejects an event signed with another secret', async () => {
    const response = await webhook()(
      await signedStripeRequest(payload, succeeded(), { secret: 'whsec_forged' }),
    )

    expect(response.status).toBe(400)
  })

  it('rejects an unsigned request', async () => {
    const req = await signedStripeRequest(payload, succeeded())
    req.headers.delete('stripe-signature')

    expect((await webhook()(req)).status).toBe(400)
  })

  it('rejects an event whose body was changed after signing', async () => {
    const req = await signedStripeRequest(payload, succeeded())
    const body = await req.text!()
    req.text = () => Promise.resolve(body.replace('pi_test_webhook', 'pi_test_changed'))

    expect((await webhook()(req)).status).toBe(400)
  })

  it('fails, so Stripe redelivers, when recording the payment throws', async () => {
    const event = stripeEvent('payment_intent.succeeded', {
      id: 'pi_test_webhook_fails',
      metadata: { mobilizehub_donation: '1' },
      object: 'payment_intent',
    })
    const find = vi.spyOn(payload, 'find').mockRejectedValueOnce(new Error('boom'))

    try {
      expect((await webhook()(await signedStripeRequest(payload, event))).status).toBe(500)
    } finally {
      find.mockRestore()
    }
  })

  it('fails, so Stripe retries, until the webhook secret is set', async () => {
    const handler = stripeWebhookHandler({
      payments: { currencies: [], stripe: { secretKey: 'sk_test_unset' } },
    } as PaymentsPluginConfig)

    expect((await handler(await signedStripeRequest(payload, succeeded()))).status).toBe(500)
  })
})

describe('donations', () => {
  const donation = (suffix: string, extra: Record<string, unknown> = {}) =>
    payload.create({
      collection: 'donations',
      data: {
        name: `Fund the campaign ${suffix}`,
        slug: `fund-the-campaign-${suffix}`,
        amounts: [{ amount: 10 }, { amount: 25 }, { amount: 50 }],
        contactFields: [{ blockType: 'email', label: 'Email', required: true }],
        currency: 'NZD',
        defaultAmount: 25,
        status: 'published',
        ...extra,
      },
      overrideAccess: true,
    })

  it('can be published, and lists the payments made to it', async () => {
    const suffix = `${Date.now()}`
    const page = await donation(suffix)

    expect(page).toMatchObject({ allowCustomAmount: true, minimumAmount: 1, status: 'published' })

    const transaction = await payload.create({
      collection: 'transactions',
      data: { amount: 2500, currency: 'NZD', donation: page.id },
      overrideAccess: true,
    })

    const withTransactions = await payload.findByID({
      id: page.id,
      collection: 'donations',
      overrideAccess: true,
    })

    expect(
      withTransactions.transactions?.docs?.map((t) => (typeof t === 'object' ? t.id : t)),
    ).toEqual([transaction.id])
  })

  it('refuses a default amount below the minimum', async () => {
    await expect(
      donation(`${Date.now()}-low`, { defaultAmount: 2, minimumAmount: 5 }),
    ).rejects.toThrow(/Default amount/)
  })
})

describe('starting a payment', () => {
  const paymentEndpoint = () => {
    const endpoint = config.endpoints.find(
      (e) => e.path === '/donations.createPayment' && e.method === 'post',
    )

    if (!endpoint) {
      throw new Error('Payment endpoint is not registered')
    }

    return endpoint.handler
  }

  const start = async (body: unknown) =>
    paymentEndpoint()(
      await createPayloadRequest({
        payload,
        req: {
          json: () => Promise.resolve(body),
          url: 'http://localhost:3000/api/donations.createPayment',
        },
        user: null,
      }),
    )

  const donation = (extra: Record<string, unknown> = {}) =>
    payload.create({
      collection: 'donations',
      data: {
        name: `Give ${Date.now()}`,
        slug: `give-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        amounts: [{ amount: 10 }, { amount: 25 }],
        contactFields: [
          { blockType: 'email', label: 'Email', required: true },
          { blockType: 'firstName', label: 'First name', required: true },
        ],
        currency: 'NZD',
        minimumAmount: 5,
        status: 'published',
        ...extra,
      },
      overrideAccess: true,
    })

  const mockStripe = async () => {
    // The endpoint uses this same client, created once per key.
    const stripe = await getStripe({ stripe: { secretKey: 'sk_test_unset' } })

    const mocks = [
      vi.spyOn(stripe.paymentIntents, 'create').mockResolvedValue({
        id: 'pi_test_123',
        client_secret: 'pi_test_123_secret_abc',
      } as never),
      vi.spyOn(stripe.customers, 'list').mockResolvedValue({ data: [] } as never),
      vi.spyOn(stripe.customers, 'create').mockResolvedValue({ id: 'cus_test_new' } as never),
      vi.spyOn(stripe.subscriptions, 'create').mockResolvedValue({
        id: 'sub_test_123',
        latest_invoice: { confirmation_secret: { client_secret: 'pi_test_sub_secret_abc' } },
      } as never),
      vi.spyOn(stripe.products, 'create').mockResolvedValue({ id: 'prod_test_new' } as never),
      vi
        .spyOn(stripe.products, 'retrieve')
        .mockResolvedValue({ id: 'prod_test_new', active: true } as never),
    ] as const

    return {
      createCustomer: mocks[2],
      createIntent: mocks[0],
      createProduct: mocks[4],
      createSubscription: mocks[3],
      restore: () => mocks.forEach((mock) => mock.mockRestore()),
    }
  }

  const data = { email: 'giver@example.com', firstName: 'Gia', role: 'admin' }

  it('starts a PaymentIntent carrying the donation and contact, and saves nothing', async () => {
    const page = await donation()
    const stripe = await mockStripe()
    const transactionsBefore = await payload.count({ collection: 'transactions', overrideAccess: true })

    try {
      const response = await start({ amount: 25, data, donationId: page.id })

      expect(response.status).toBe(201)
      expect(await response.json()).toEqual({
        data: {
          clientSecret: 'pi_test_123_secret_abc',
          confirmation: { type: 'message', message: 'Thank you for your donation.' },
        },
        success: true,
      })

      expect(stripe.createCustomer).toHaveBeenCalledWith({ name: 'Gia', email: 'giver@example.com' })

      const [params] = stripe.createIntent.mock.calls[0] as [Stripe.PaymentIntentCreateParams]

      expect(params).toEqual({
        amount: 2500,
        automatic_payment_methods: { enabled: true },
        currency: 'nzd',
        customer: 'cus_test_new',
        description: page.name,
        metadata: {
          contact_email: 'giver@example.com',
          contact_firstName: 'Gia',
          mobilizehub_donation: String(page.id),
        },
      })

      // Nothing is saved until Stripe confirms the payment.
      expect(await payload.count({ collection: 'transactions', overrideAccess: true })).toEqual(
        transactionsBefore,
      )
      expect(
        (
          await payload.count({
            collection: 'contacts',
            overrideAccess: true,
            where: { email: { equals: data.email } },
          })
        ).totalDocs,
      ).toBe(0)
    } finally {
      stripe.restore()
    }
  })

  it('starts a monthly subscription as a subscription against the page\'s one Product', async () => {
    const page = await donation({ frequencies: ['one-off', 'monthly'] })
    const stripe = await mockStripe()

    try {
      const response = await start({ amount: 10, data, donationId: page.id, frequency: 'monthly' })

      expect(response.status).toBe(201)
      expect((await response.json()).data.clientSecret).toBe('pi_test_sub_secret_abc')
      expect(stripe.createIntent).not.toHaveBeenCalled()
      expect(stripe.createProduct).toHaveBeenCalledWith({
        name: page.name,
        metadata: { mobilizehub_donation: String(page.id) },
      })
      expect(stripe.createSubscription.mock.calls[0]?.[0]).toEqual({
        customer: 'cus_test_new',
        description: page.name,
        expand: ['latest_invoice.confirmation_secret'],
        items: [
          {
            price_data: {
              currency: 'nzd',
              product: 'prod_test_new',
              recurring: { interval: 'month' },
              unit_amount: 1000,
            },
          },
        ],
        metadata: {
          contact_email: 'giver@example.com',
          contact_firstName: 'Gia',
          mobilizehub_donation: String(page.id),
          mobilizehub_frequency: 'monthly',
        },
        payment_behavior: 'default_incomplete',
        payment_settings: { save_default_payment_method: 'on_subscription' },
      })

      // The Product is saved on the page and reused for the next payment.
      const saved = await payload.findByID({ id: page.id, collection: 'donations', overrideAccess: true })
      expect(saved.stripeProductId).toBe('prod_test_new')

      await start({ amount: 20, data, donationId: page.id, frequency: 'monthly' })
      expect(stripe.createProduct).toHaveBeenCalledTimes(1)
    } finally {
      stripe.restore()
    }
  })

  it('rejects a frequency the donation does not offer', async () => {
    const page = await donation()
    const stripe = await mockStripe()

    try {
      const response = await start({ amount: 25, data, donationId: page.id, frequency: 'yearly' })

      expect(response.status).toBe(400)
      expect((await response.json()).error.message).toBe("This donation doesn't take yearly payments")
      expect(stripe.createSubscription).not.toHaveBeenCalled()
    } finally {
      stripe.restore()
    }
  })

  it("reuses a known contact's Stripe customer, and returns the donation's redirect", async () => {
    const page = await donation({ confirmationType: 'redirect', url: '/thank-you' })
    const known = await payload.create({
      collection: 'contacts',
      data: { email: `customer-${Date.now()}@example.com`, stripeCustomerId: 'cus_test_known' },
      overrideAccess: true,
    })
    const stripe = await mockStripe()

    try {
      const response = await start({
        amount: 10,
        data: { ...data, email: known.email },
        donationId: page.id,
      })

      expect((await response.json()).data.confirmation).toEqual({
        type: 'redirect',
        redirect: '/thank-you',
      })
      expect(stripe.createIntent.mock.calls[0]?.[0]).toMatchObject({ customer: 'cus_test_known' })
      expect(stripe.createCustomer).not.toHaveBeenCalled()
    } finally {
      stripe.restore()
    }
  })

  it('rejects disallowed amounts, missing details and unpublished donations', async () => {
    const page = await donation()
    const fixed = await donation({ allowCustomAmount: false })
    const draft = await donation({ status: 'draft' })
    const optionalEmail = await donation({
      contactFields: [{ blockType: 'email', label: 'Email', required: false }],
    })
    const stripe = await mockStripe()

    try {
      const tooSmall = await start({ amount: 2, data, donationId: page.id })
      expect(tooSmall.status).toBe(400)
      expect((await tooSmall.json()).error.message).toBe('Amount must be at least 5')

      const noEmail = await start({ amount: 25, data: { firstName: 'Gia' }, donationId: optionalEmail.id })
      expect(noEmail.status).toBe(400)
      expect((await noEmail.json()).error.message).toBe('email is required')

      expect((await start({ amount: 30, data, donationId: fixed.id })).status).toBe(400)
      expect(
        (await start({ amount: 25, data: { email: 'a@example.com' }, donationId: page.id }))
          .status,
      ).toBe(400)
      expect((await start({ amount: -1, data, donationId: page.id })).status).toBe(400)
      expect((await start({ amount: 25, data, donationId: draft.id })).status).toBe(404)
      expect(stripe.createIntent).not.toHaveBeenCalled()
    } finally {
      stripe.restore()
    }
  })

  it("answers 502 when Stripe won't start the payment", async () => {
    const page = await donation()
    const stripe = await mockStripe()
    stripe.createIntent.mockRejectedValue(new Error('Stripe is down'))

    try {
      expect((await start({ amount: 25, data, donationId: page.id })).status).toBe(502)
    } finally {
      stripe.restore()
    }
  })
})

describe('recording a payment', () => {
  const webhook = () =>
    config.endpoints.find((e) => e.path === '/webhooks/stripe' && e.method === 'post')!.handler

  const deliver = async (event: Stripe.Event) =>
    webhook()(await signedStripeRequest(payload, event))

  const donation = () =>
    payload.create({
      collection: 'donations',
      data: {
        name: `Record ${Date.now()}`,
        slug: `record-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        contactFields: [{ blockType: 'email', label: 'Email', required: true }],
        currency: 'NZD',
        status: 'published',
      },
      overrideAccess: true,
    })

  let sequence = 0

  const succeeded = (metadata: Record<string, string>, extra: Record<string, unknown> = {}) =>
    stripeEvent('payment_intent.succeeded', {
      id: `pi_test_record_${Date.now()}_${++sequence}`,
      amount: 2500,
      amount_received: 2500,
      created: Math.floor(Date.now() / 1000),
      currency: 'nzd',
      customer: `cus_test_${sequence}`,
      metadata,
      object: 'payment_intent',
      status: 'succeeded',
      ...extra,
    })

  const transactionsFor = async (paymentIntent: string) =>
    (
      await payload.find({
        collection: 'transactions',
        depth: 0,
        overrideAccess: true,
        where: { stripePaymentIntentId: { equals: paymentIntent } },
      })
    ).docs

  it('creates the contact and a succeeded transaction', async () => {
    const page = await donation()
    const email = `donor-${Date.now()}@example.com`
    const event = succeeded({
      contact_email: email,
      contact_emailOptIn: 'true',
      contact_firstName: 'Dana',
      mobilizehub_donation: String(page.id),
    })

    expect((await deliver(event)).status).toBe(200)

    const [transaction] = await transactionsFor(event.data.object.id)
    const {
      docs: [contact],
    } = await payload.find({
      collection: 'contacts',
      overrideAccess: true,
      where: { email: { equals: email } },
    })

    expect(contact).toMatchObject({
      emailOptIn: true,
      firstName: 'Dana',
      stripeCustomerId: event.data.object.customer,
    })
    expect(transaction).toMatchObject({
      amount: 2500,
      contact: contact.id,
      currency: 'NZD',
      donation: page.id,
      frequency: 'one-off',
      source: 'stripe',
      status: 'succeeded',
    })
  })

  it('records a repeated event once, even when deliveries overlap', async () => {
    const page = await donation()
    const event = succeeded({
      contact_email: `repeat-${Date.now()}@example.com`,
      mobilizehub_donation: String(page.id),
    })

    const overlapping = await Promise.all([deliver(event), deliver(event)])
    const again = await deliver(event)

    expect([...overlapping, again].map((r) => r.status)).toEqual([200, 200, 200])

    expect(await transactionsFor(event.data.object.id)).toHaveLength(1)
  })

  it('updates an existing contact rather than adding another', async () => {
    const page = await donation()
    const existing = await payload.create({
      collection: 'contacts',
      data: { email: `known-${Date.now()}@example.com`, lastName: 'Kept' },
      overrideAccess: true,
    })

    await deliver(
      succeeded({
        contact_email: existing.email,
        contact_firstName: 'New',
        mobilizehub_donation: String(page.id),
      }),
    )

    const { docs } = await payload.find({
      collection: 'contacts',
      overrideAccess: true,
      where: { email: { equals: existing.email } },
    })

    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ firstName: 'New', lastName: 'Kept' })
  })

  it('tags and thanks the donor once, when the payment is recorded', async () => {
    const tag = await payload.create({
      collection: 'tags',
      data: { name: `Donor ${Date.now()}` },
      overrideAccess: true,
    })
    const page = await payload.create({
      collection: 'donations',
      data: {
        name: `Thanks ${Date.now()}`,
        slug: `thanks-${Date.now()}`,
        autoresponse: {
          content: lexicalContent,
          enabled: true,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          subject: 'Thank you for your donation',
        },
        contactFields: [{ blockType: 'email', label: 'Email', required: true }],
        currency: 'NZD',
        status: 'published',
        tags: [tag.id],
      },
      overrideAccess: true,
    })
    const email = `thanked-${Date.now()}@example.com`
    const event = succeeded({ contact_email: email, mobilizehub_donation: String(page.id) })
    const before = sentEmails.length
    const thanked = () => sentEmails.slice(before).filter((m) => m.to === email)

    await deliver(event)
    await payload.jobs.run({ overrideAccess: true, queue: 'send-emails' })

    expect(thanked()).toHaveLength(1)
    expect(thanked()[0].subject).toBe('Thank you for your donation')

    await deliver(event)
    await payload.jobs.run({ overrideAccess: true, queue: 'send-emails' })

    expect(thanked()).toHaveLength(1)

    const {
      docs: [contact],
    } = await payload.find({
      collection: 'contacts',
      depth: 0,
      overrideAccess: true,
      where: { email: { equals: email } },
    })

    expect(contact.tags).toEqual([tag.id])
  })

  it("ignores payments a donation didn't start", async () => {
    const event = succeeded({ order: '123' })

    expect((await deliver(event)).status).toBe(200)
    expect(await transactionsFor(event.data.object.id)).toHaveLength(0)
  })

  const refunded = (paymentIntent: string, amountRefunded: number) =>
    stripeEvent('charge.refunded', {
      id: `ch_test_${Date.now()}_${++sequence}`,
      amount: 2500,
      amount_refunded: amountRefunded,
      object: 'charge',
      payment_intent: paymentIntent,
      refunded: amountRefunded >= 2500,
    })

  const retrievePaymentIntent = async (paymentIntent: Stripe.PaymentIntent) => {
    // The webhook uses this same client, created once per key.
    const stripe = await getStripe({ stripe: { secretKey: 'sk_test_unset' } })

    return vi.spyOn(stripe.paymentIntents, 'retrieve').mockResolvedValue(paymentIntent as never)
  }

  const day = 24 * 60 * 60

  const invoicePaid = (
    subscription: string,
    metadata: Record<string, string>,
    extra: Record<string, unknown> = {},
  ) => {
    const now = Math.floor(Date.now() / 1000)

    return stripeEvent('invoice.paid', {
      id: `in_test_${Date.now()}_${++sequence}`,
      amount_paid: 1000,
      billing_reason: 'subscription_create',
      created: now,
      currency: 'nzd',
      customer: `cus_test_${sequence}`,
      lines: { data: [{ period: { end: now + 30 * day, start: now } }] },
      object: 'invoice',
      parent: {
        type: 'subscription_details',
        subscription_details: { metadata, subscription },
      },
      status_transitions: { paid_at: now },
      ...extra,
    })
  }

  const mockInvoicePayments = async () => {
    // The webhook uses this same client, created once per key.
    const stripe = await getStripe({ stripe: { secretKey: 'sk_test_unset' } })

    return vi.spyOn(stripe.invoicePayments, 'list').mockImplementation(
      (params) =>
        Promise.resolve({
          data: [{ payment: { type: 'payment_intent', payment_intent: `pi_for_${params?.invoice}` } }],
        }) as never,
    )
  }

  it("records a monthly subscription's first payment with its subscription", async () => {
    const page = await donation()
    const email = `monthly-${Date.now()}@example.com`
    const subscription = `sub_test_${Date.now()}`
    const event = invoicePaid(subscription, {
      contact_email: email,
      mobilizehub_donation: String(page.id),
      mobilizehub_frequency: 'monthly',
    })
    const invoicePayments = await mockInvoicePayments()

    try {
      expect((await deliver(event)).status).toBe(200)

      const {
        docs: [transaction],
      } = await payload.find({
        collection: 'transactions',
        overrideAccess: true,
        where: { stripeInvoiceId: { equals: event.data.object.id } },
      })

      expect(transaction).toMatchObject({
        amount: 1000,
        currency: 'NZD',
        donation: { id: page.id },
        frequency: 'monthly',
        paidUntil: new Date(event.data.object.lines.data[0].period.end * 1000).toISOString(),
        status: 'succeeded',
        stripePaymentIntentId: `pi_for_${event.data.object.id}`,
        stripeSubscriptionId: subscription,
        subscriptionStatus: 'active',
      })
      expect(transaction?.contact).toMatchObject({ email, stripeCustomerId: event.data.object.customer })

      await deliver(event)
      expect(
        (
          await payload.count({
            collection: 'transactions',
            overrideAccess: true,
            where: { stripeSubscriptionId: { equals: subscription } },
          })
        ).totalDocs,
      ).toBe(1)
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it("leaves a subscription's own PaymentIntent to its invoice", async () => {
    const page = await donation()
    const event = succeeded({
      contact_email: `sub-intent-${Date.now()}@example.com`,
      mobilizehub_donation: String(page.id),
      mobilizehub_frequency: 'monthly',
    })

    expect((await deliver(event)).status).toBe(200)
    expect(await transactionsFor(event.data.object.id)).toHaveLength(0)
  })

  it('records each renewal, linked to the first payment, without thanking again', async () => {
    const page = await payload.create({
      collection: 'donations',
      data: {
        name: `Renew ${Date.now()}`,
        slug: `renew-${Date.now()}`,
        autoresponse: {
          content: lexicalContent,
          enabled: true,
          fromAddress: 'dev@mobilizehub.com',
          fromName: 'Dev',
          subject: 'Thank you for giving monthly',
        },
        contactFields: [{ blockType: 'email', label: 'Email', required: true }],
        currency: 'NZD',
        status: 'published',
      },
      overrideAccess: true,
    })
    const email = `renewing-${Date.now()}@example.com`
    const subscription = `sub_test_renew_${Date.now()}`
    const metadata = {
      contact_email: email,
      mobilizehub_donation: String(page.id),
      mobilizehub_frequency: 'monthly',
    }
    const first = invoicePaid(subscription, metadata)
    const renewal = invoicePaid(subscription, metadata, {
      billing_reason: 'subscription_cycle',
      lines: {
        data: [{ period: { end: first.data.object.lines.data[0].period.end + 30 * day, start: 0 } }],
      },
    })
    const invoicePayments = await mockInvoicePayments()
    const before = sentEmails.length

    try {
      await deliver(first)
      expect((await deliver(renewal)).status).toBe(200)
      await deliver(renewal)

      const find = async (invoice: string) =>
        (
          await payload.find({
            collection: 'transactions',
            depth: 0,
            overrideAccess: true,
            where: { stripeInvoiceId: { equals: invoice } },
          })
        ).docs

      const [initial] = await find(first.data.object.id)
      const renewals = await find(renewal.data.object.id)

      expect(renewals).toHaveLength(1)
      expect(renewals[0]).toMatchObject({
        amount: 1000,
        contact: initial?.contact,
        donation: page.id,
        frequency: 'monthly',
        initialTransaction: initial?.id,
        stripePaymentIntentId: `pi_for_${renewal.data.object.id}`,
      })
      expect(renewals[0]?.stripeSubscriptionId).toBeFalsy()
      expect(initial).toMatchObject({
        paidUntil: new Date(renewal.data.object.lines.data[0].period.end * 1000).toISOString(),
        subscriptionStatus: 'active',
      })

      await payload.jobs.run({ overrideAccess: true, queue: 'send-emails' })
      expect(sentEmails.slice(before).filter((m) => m.to === email)).toHaveLength(1)
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it('fails a renewal that arrives before the first payment, so Stripe sends it again', async () => {
    const page = await donation()
    const renewal = invoicePaid(
      `sub_test_early_${Date.now()}`,
      {
        contact_email: `early-${Date.now()}@example.com`,
        mobilizehub_donation: String(page.id),
        mobilizehub_frequency: 'monthly',
      },
      { billing_reason: 'subscription_cycle' },
    )
    const invoicePayments = await mockInvoicePayments()

    try {
      expect((await deliver(renewal)).status).toBe(500)
      expect(await transactionsFor(`pi_for_${renewal.data.object.id}`)).toHaveLength(0)
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it('follows a subscription as it lapses, revives and is cancelled', async () => {
    const page = await donation()
    const subscription = `sub_test_status_${Date.now()}`
    const first = invoicePaid(subscription, {
      contact_email: `status-${Date.now()}@example.com`,
      mobilizehub_donation: String(page.id),
      mobilizehub_frequency: 'monthly',
    })
    const invoicePayments = await mockInvoicePayments()
    const now = Math.floor(Date.now() / 1000)
    let created = now

    const change = (
      type: 'customer.subscription.deleted' | 'customer.subscription.updated',
      fields: Record<string, unknown>,
    ) => ({
      ...stripeEvent(type, { id: subscription, object: 'subscription', ...fields }),
      created: ++created,
    })

    const status = async () =>
      (
        await payload.find({
          collection: 'transactions',
          depth: 0,
          overrideAccess: true,
          where: { stripeSubscriptionId: { equals: subscription } },
        })
      ).docs[0]?.subscriptionStatus

    try {
      await deliver(first)

      await deliver(change('customer.subscription.updated', { status: 'unpaid' }))
      expect(await status()).toBe('lapsed')

      await deliver(change('customer.subscription.updated', { status: 'active' }))
      expect(await status()).toBe('active')

      const cancelled = change('customer.subscription.deleted', {
        cancellation_details: { reason: 'cancellation_requested' },
        status: 'canceled',
      })
      expect((await deliver(cancelled)).status).toBe(200)
      expect(await status()).toBe('cancelled')

      // An older event arriving late doesn't undo it.
      await deliver({
        ...stripeEvent('customer.subscription.updated', {
          id: subscription,
          object: 'subscription',
          status: 'active',
        }),
        created: now,
      })
      expect(await status()).toBe('cancelled')
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it('marks a subscription lapsed when Stripe ends it for failed payments', async () => {
    const page = await donation()
    const subscription = `sub_test_failed_${Date.now()}`
    const invoicePayments = await mockInvoicePayments()

    try {
      await deliver(
        invoicePaid(subscription, {
          contact_email: `failed-${Date.now()}@example.com`,
          mobilizehub_donation: String(page.id),
          mobilizehub_frequency: 'yearly',
        }),
      )
      await deliver(
        stripeEvent('customer.subscription.deleted', {
          id: subscription,
          cancellation_details: { reason: 'payment_failed' },
          object: 'subscription',
          status: 'canceled',
        }),
      )

      const {
        docs: [transaction],
      } = await payload.find({
        collection: 'transactions',
        depth: 0,
        overrideAccess: true,
        where: { stripeSubscriptionId: { equals: subscription } },
      })

      expect(transaction?.subscriptionStatus).toBe('lapsed')
      expect(transaction?.activity?.map((entry) => entry.type)).toEqual([
        'invoice.paid',
        'customer.subscription.deleted',
      ])
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it('records partial and full refunds, and ignores repeated or late events', async () => {
    const page = await donation()
    const payment = succeeded({
      contact_email: `refund-${Date.now()}@example.com`,
      mobilizehub_donation: String(page.id),
    })
    const id = payment.data.object.id
    const partial = refunded(id, 1000)

    await deliver(payment)

    expect((await deliver(partial)).status).toBe(200)
    expect((await transactionsFor(id))[0]).toMatchObject({
      amountRefunded: 1000,
      status: 'succeeded',
    })

    await deliver(refunded(id, 2500))
    await deliver(partial)

    const [transaction] = await transactionsFor(id)

    expect(transaction).toMatchObject({ amountRefunded: 2500, status: 'refunded' })
    expect(transaction?.activity?.map((entry) => entry.type)).toEqual([
      'payment_intent.succeeded',
      'charge.refunded',
      'charge.refunded',
    ])
  })

  it('records the payment first when its refund arrives before it', async () => {
    const page = await donation()
    const payment = succeeded({
      contact_email: `early-refund-${Date.now()}@example.com`,
      mobilizehub_donation: String(page.id),
    })
    const retrieve = await retrievePaymentIntent(payment.data.object)

    try {
      expect((await deliver(refunded(payment.data.object.id, 2500))).status).toBe(200)
      expect(await transactionsFor(payment.data.object.id)).toMatchObject([
        { amount: 2500, amountRefunded: 2500, status: 'refunded' },
      ])
    } finally {
      retrieve.mockRestore()
    }
  })

  it("ignores refunds of payments a donation didn't start", async () => {
    const payment = succeeded({})
    const retrieve = await retrievePaymentIntent(payment.data.object)

    try {
      expect((await deliver(refunded(payment.data.object.id, 2500))).status).toBe(200)
      expect(await transactionsFor(payment.data.object.id)).toHaveLength(0)
    } finally {
      retrieve.mockRestore()
    }
  })
})

describe('memberships', () => {
  // Each payment queues its donation's autoresponse. Run them, so later
  // test runs on this database don't find them ahead of their own jobs.
  afterAll(async () => {
    await payload.jobs.run({ limit: 100, overrideAccess: true, queue: 'send-emails' })
  })

  const webhook = () =>
    config.endpoints.find((e) => e.path === '/webhooks/stripe' && e.method === 'post')!.handler

  const deliver = async (event: Stripe.Event) =>
    webhook()(await signedStripeRequest(payload, event))

  const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`

  const createType = () =>
    payload.create({
      collection: 'memberships',
      data: { name: `Member ${unique()}` },
      overrideAccess: true,
    })

  const donation = (extra: Record<string, unknown> = {}) =>
    payload.create({
      collection: 'donations',
      data: {
        name: `Members ${unique()}`,
        slug: `members-${unique()}`,
        contactFields: [{ blockType: 'email', label: 'Email', required: true }],
        currency: 'NZD',
        frequencies: ['one-off', 'monthly', 'yearly'],
        status: 'published',
        ...extra,
      },
      overrideAccess: true,
    })

  const contactOf = async (email: string) =>
    (
      await payload.find({
        collection: 'contacts',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]

  const membershipsOf = async (email: string) => {
    const contact = await contactOf(email)

    if (!contact) {
      return []
    }

    return (
      await payload.find({
        collection: 'members',
        depth: 0,
        overrideAccess: true,
        sort: 'createdAt',
        where: { contact: { equals: contact.id } },
      })
    ).docs
  }

  const staff = async () =>
    (await payload.find({ collection: 'users', limit: 1, overrideAccess: true })).docs[0]

  let sequence = 0

  const invoicePaid = (subscription: string, metadata: Record<string, string>) => {
    const now = Math.floor(Date.now() / 1000)

    return stripeEvent('invoice.paid', {
      id: `in_test_member_${Date.now()}_${++sequence}`,
      amount_paid: 1000,
      billing_reason: 'subscription_create',
      created: now,
      currency: 'nzd',
      customer: `cus_test_member_${sequence}`,
      lines: { data: [{ period: { end: now + 30 * 24 * 60 * 60, start: now } }] },
      object: 'invoice',
      parent: { type: 'subscription_details', subscription_details: { metadata, subscription } },
      status_transitions: { paid_at: now },
    })
  }

  const mockInvoicePayments = async () => {
    // The webhook uses this same client, created once per key.
    const stripe = await getStripe({ stripe: { secretKey: 'sk_test_unset' } })

    return vi.spyOn(stripe.invoicePayments, 'list').mockImplementation(
      (params) =>
        Promise.resolve({
          data: [{ payment: { type: 'payment_intent', payment_intent: `pi_for_${params?.invoice}` } }],
        }) as never,
    )
  }

  const giveMonthly = (page: { id: number | string }, email: string, subscription: string) =>
    deliver(
      invoicePaid(subscription, {
        contact_email: email,
        mobilizehub_donation: String(page.id),
        mobilizehub_frequency: 'monthly',
      }),
    )

  it('makes a contact who signs a petition with a membership a member', async () => {
    const type = await createType()
    const petition = await payload.create({
      collection: 'petitions',
      data: {
        name: `Members petition ${unique()}`,
        slug: `members-petition-${unique()}`,
        contactFields: [{ blockType: 'email', label: 'Email', required: true }],
        membership: type.id,
        status: 'published',
      },
      overrideAccess: true,
    })
    const email = `signer-${unique()}@example.com`
    const signature = await payload.create({
      collection: 'petitionSignatures',
      data: { data: { email }, petition: petition.id },
      overrideAccess: true,
    })

    expect(await membershipsOf(email)).toMatchObject([
      {
        membership: type.id,
        source: 'action',
        status: 'active',
        submission: { relationTo: 'petitionSignatures', value: signature.id },
      },
    ])
  })

  it("makes a monthly donor a member of the donation's type, once", async () => {
    const type = await createType()
    const page = await donation({ membership: type.id })
    const email = `member-${unique()}@example.com`
    const subscription = `sub_test_member_${unique()}`
    const invoicePayments = await mockInvoicePayments()

    try {
      const first = invoicePaid(subscription, {
        contact_email: email,
        mobilizehub_donation: String(page.id),
        mobilizehub_frequency: 'monthly',
      })

      expect((await deliver(first)).status).toBe(200)
      expect((await deliver(first)).status).toBe(200)

      const {
        docs: [transaction],
      } = await payload.find({
        collection: 'transactions',
        depth: 0,
        overrideAccess: true,
        where: { stripeSubscriptionId: { equals: subscription } },
      })

      expect(await membershipsOf(email)).toMatchObject([
        {
          membership: type.id,
          source: 'subscription',
          status: 'active',
          submission: { relationTo: 'transactions', value: transaction.id },
        },
      ])
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it('gives no membership when the donation has none, and makes a one-off donor a member', async () => {
    const type = await createType()
    const withoutType = await donation()
    const withType = await donation({ membership: type.id })
    const monthlyEmail = `no-type-${unique()}@example.com`
    const oneOffEmail = `one-off-${unique()}@example.com`
    const invoicePayments = await mockInvoicePayments()

    try {
      await giveMonthly(withoutType, monthlyEmail, `sub_test_no_type_${unique()}`)
      await deliver(
        stripeEvent('payment_intent.succeeded', {
          id: `pi_test_one_off_member_${unique()}`,
          amount: 2500,
          amount_received: 2500,
          created: Math.floor(Date.now() / 1000),
          currency: 'nzd',
          metadata: { contact_email: oneOffEmail, mobilizehub_donation: String(withType.id) },
          object: 'payment_intent',
          status: 'succeeded',
        }),
      )

      expect(await membershipsOf(monthlyEmail)).toHaveLength(0)
      expect(await membershipsOf(oneOffEmail)).toMatchObject([
        { membership: type.id, source: 'action', status: 'active' },
      ])
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it("follows the subscription", async () => {
    const type = await createType()
    const page = await donation({ membership: type.id })
    const email = `follows-${unique()}@example.com`
    const subscription = `sub_test_follows_${unique()}`
    const invoicePayments = await mockInvoicePayments()
    let created = Math.floor(Date.now() / 1000)

    const change = (
      type: 'customer.subscription.deleted' | 'customer.subscription.updated',
      fields: Record<string, unknown>,
    ) => ({
      ...stripeEvent(type, { id: subscription, object: 'subscription', ...fields }),
      created: ++created,
    })

    const membership = async () => (await membershipsOf(email))[0]

    try {
      await giveMonthly(page, email, subscription)

      await deliver(change('customer.subscription.updated', { status: 'unpaid' }))
      expect((await membership())?.status).toBe('lapsed')
      expect((await membership())?.endsAt).toBeTruthy()

      await deliver(change('customer.subscription.updated', { status: 'active' }))
      expect((await membership())?.status).toBe('active')
      expect((await membership())?.endsAt).toBeFalsy()

      await deliver(
        change('customer.subscription.deleted', {
          cancellation_details: { reason: 'cancellation_requested' },
          status: 'canceled',
        }),
      )
      expect(await membership()).toMatchObject({ status: 'cancelled' })
      expect((await membership())?.endsAt).toBeTruthy()
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it('creates no second membership for a contact who already has an active one', async () => {
    const type = await createType()
    const page = await donation({ membership: type.id })
    const email = `twice-${unique()}@example.com`
    const invoicePayments = await mockInvoicePayments()

    try {
      expect((await giveMonthly(page, email, `sub_test_twice_a_${unique()}`)).status).toBe(200)
      expect((await giveMonthly(page, email, `sub_test_twice_b_${unique()}`)).status).toBe(200)

      expect(await membershipsOf(email)).toHaveLength(1)
    } finally {
      invoicePayments.mockRestore()
    }
  })

  it("lets staff add each membership once, but not change or delete a subscription's", async () => {
    const user = await staff()
    const type = await createType()
    const other = await createType()
    const page = await donation({ membership: type.id })
    const email = `manual-${unique()}@example.com`
    const invoicePayments = await mockInvoicePayments()

    try {
      // A monthly subscription makes them a member of `type`.
      await giveMonthly(page, email, `sub_test_manual_${unique()}`)
    } finally {
      invoicePayments.mockRestore()
    }

    const contact = await contactOf(email)
    const [fromSubscription] = await membershipsOf(email)
    const add = (membership: number | string) =>
      payload.create({
        collection: 'members',
        data: { contact: contact.id, membership },
        overrideAccess: false,
        user,
      })

    await expect(add(type.id)).rejects.toMatchObject({
      data: { errors: [{ path: 'membership' }] },
    })

    const manual = await add(other.id)

    expect(manual).toMatchObject({ source: 'manual', status: 'active' })

    // Staff can't edit or delete the subscription's membership.
    const edited = await payload.update({
      id: fromSubscription.id,
      collection: 'members',
      data: { membership: other.id, status: 'cancelled' },
      overrideAccess: false,
      user,
    })

    expect(edited).toMatchObject({ membership: { id: type.id }, status: 'active' })
    await expect(
      payload.delete({ id: fromSubscription.id, collection: 'members', overrideAccess: false, user }),
    ).rejects.toThrow()

    // An end date can be set while the membership is active.
    const planned = '2030-12-31T00:00:00.000Z'
    const ending = await payload.update({
      id: manual.id,
      collection: 'members',
      data: { endsAt: planned },
      overrideAccess: false,
      user,
    })

    expect(ending).toMatchObject({ endsAt: planned, status: 'active' })

    const cancelled = await payload.update({
      id: manual.id,
      collection: 'members',
      data: { status: 'cancelled' },
      overrideAccess: false,
      user,
    })

    expect(cancelled.endsAt).toBe(planned)

    // An end date staff enter is kept.
    const endsAt = '2026-01-31T00:00:00.000Z'
    const backdated = await payload.update({
      id: manual.id,
      collection: 'members',
      data: { endsAt, status: 'lapsed' },
      overrideAccess: false,
      user,
    })

    expect(backdated).toMatchObject({ endsAt, status: 'lapsed' })

    // Both show on the contact and on each membership.
    const withJoins = await payload.findByID({
      id: contact.id,
      collection: 'contacts',
      depth: 0,
      overrideAccess: true,
    })
    const typeWithMembers = await payload.findByID({
      id: type.id,
      collection: 'memberships',
      depth: 0,
      overrideAccess: true,
    })

    expect(withJoins.memberships?.docs).toHaveLength(2)
    expect(typeWithMembers.members?.docs).toEqual([fromSubscription.id])
  })

  it("won't delete a membership with members", async () => {
    const type = await createType()
    const contact = await payload.create({
      collection: 'contacts',
      data: { email: `held-${unique()}@example.com` },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'members',
      data: { contact: contact.id, membership: type.id },
      overrideAccess: true,
    })

    await expect(
      payload.delete({ id: type.id, collection: 'memberships', overrideAccess: true }),
    ).rejects.toThrow(/can't be deleted/)
  })
})
