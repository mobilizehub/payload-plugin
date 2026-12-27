import type { Payload, PayloadHandler, PayloadRequest, SanitizedConfig } from 'payload'

import configPromise from '@payload-config'
import { createPayloadRequest, getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { signedStripeRequest, stripeEvent } from '../dev/helpers/stripeEvents.js'
import { getStripe } from '../src/payments/stripe/client.js'
import { createSendBroadcastsTask } from '../src/tasks/sendBroadcastsTask.js'
import { createSendEmailTask } from '../src/tasks/sendEmailTask.js'
import { mobilizehubConfig } from './mobilizehub.config.js'
import { SEED_TENANTS } from './seed.js'

let payload: Payload
let config: SanitizedConfig

type Tenant = { id: number; slug: string }

let forest: Tenant
let river: Tenant

const lexicalContent = {
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [
          { type: 'text', detail: 0, format: 0, mode: 'normal', style: '', text: 'Hi', version: 1 },
        ],
        direction: null,
        format: '',
        indent: 0,
        textFormat: 0,
        textStyle: '',
        version: 1,
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    version: 1,
  },
}

const contactFields = [{ blockType: 'email', label: 'Email', required: true }]

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

const tenantID = (value: unknown): unknown =>
  value && typeof value === 'object' ? (value as { id: unknown }).id : value

/**
 * The handler of one of the plugin's registered endpoints, so tests run with
 * the app's real plugin options (tenancy on).
 */
const endpoint = (path: string): PayloadHandler => {
  const found = config.endpoints.find((e) => e.path === path && e.method === 'post')

  if (!found) {
    throw new Error(`Endpoint ${path} is not registered`)
  }

  return found.handler
}

/**
 * A request as it arrives at a public endpoint over REST, with nobody logged
 * in. REST matters: the multi-tenant plugin only lets anonymous Local API
 * writes set a tenant.
 */
const publicRequest = (json: unknown): Promise<PayloadRequest> =>
  createPayloadRequest({
    payload,
    req: { json: () => Promise.resolve(json), payloadAPI: 'REST' },
    user: null,
  })

/**
 * A REST request from one organisation's admin.
 */
const adminRequest = async (email: string, json: unknown): Promise<PayloadRequest> => {
  const {
    docs: [user],
  } = await payload.find({
    collection: 'users',
    limit: 1,
    overrideAccess: true,
    where: { email: { equals: email } },
  })

  return createPayloadRequest({
    payload,
    req: { json: () => Promise.resolve(json), payloadAPI: 'REST' },
    user: { ...user, collection: 'users' } as never,
  })
}

const createPetition = (tenant: Tenant, data: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'petitions',
    data: {
      name: `Petition ${unique()}`,
      slug: `petition-${unique()}`,
      contactFields,
      status: 'published',
      tenant: tenant.id,
      ...data,
    } as never,
    overrideAccess: true,
  })

const createContact = (tenant: Tenant, data: Record<string, unknown>) =>
  payload.create({
    collection: 'contacts',
    data: { emailOptIn: true, tenant: tenant.id, ...data } as never,
    overrideAccess: true,
  })

beforeAll(async () => {
  config = await configPromise
  payload = await getPayload({ config })

  const { docs } = await payload.find({ collection: 'tenants', overrideAccess: true })
  const bySlug = (slug: string) => docs.find((t) => t.slug === slug) as unknown as Tenant

  forest = bySlug(SEED_TENANTS[0].slug)
  river = bySlug(SEED_TENANTS[1].slug)
})

afterAll(async () => {
  if (payload?.db?.destroy) {
    await payload.db.destroy()
  }
})

describe('multi-tenant slugs', () => {
  it('lets two organisations each have a petition with the same slug', async () => {
    const slug = `save-${unique()}`

    await createPetition(forest, { slug })
    await createPetition(river, { slug })

    const { docs } = await payload.find({
      collection: 'petitions',
      overrideAccess: true,
      where: { slug: { equals: slug } },
    })

    expect(docs.map((doc) => tenantID(doc.tenant)).sort()).toEqual([forest.id, river.id].sort())
  })

  it('keeps slugs unique within an organisation', async () => {
    const slug = `save-${unique()}`

    await createPetition(forest, { slug })

    await expect(createPetition(forest, { slug })).rejects.toThrow()
  })

  it('duplicates a petition within its organisation', async () => {
    const original = await createPetition(forest, { name: 'Save the park', slug: `save-${unique()}` })

    const copy = await payload.duplicate({
      id: original.id,
      collection: 'petitions',
      overrideAccess: true,
    })

    expect(tenantID(copy.tenant)).toBe(forest.id)
    expect(copy.name).toBe('Save the park')
    expect(copy.slug).toBe(`${original.slug}-copy`)
  })

  it('lets two organisations each have a tag with the same name', async () => {
    const name = `Volunteers ${unique()}`

    for (const tenant of [forest, river]) {
      await payload.create({
        collection: 'tags',
        data: { name, tenant: tenant.id },
        overrideAccess: true,
      })
    }

    const { totalDocs } = await payload.count({
      collection: 'tags',
      overrideAccess: true,
      where: { name: { equals: name } },
    })

    expect(totalDocs).toBe(2)
  })
})

describe('multi-tenant submissions', () => {
  it("a signature creates the contact in the petition's organisation only", async () => {
    const email = `both-${unique()}@example.com`

    // The same person is already a contact of the other organisation.
    const riverContact = await createContact(river, { email, firstName: 'River' })
    const petition = await createPetition(forest)

    const response = await endpoint('/petitions.createSignature')(
      await publicRequest({ data: { email, firstName: 'Forest' }, petitionId: petition.id }),
    )

    expect(response.status).toBe(201)

    const { docs: contacts } = await payload.find({
      collection: 'contacts',
      overrideAccess: true,
      where: { email: { equals: email } },
    })

    expect(contacts).toHaveLength(2)

    const forestContact = contacts.find((c) => tenantID(c.tenant) === forest.id)
    expect(forestContact?.firstName).toBe('Forest')

    // The other organisation's contact is untouched.
    const unchanged = await payload.findByID({
      id: riverContact.id,
      collection: 'contacts',
      overrideAccess: true,
    })
    expect(unchanged.firstName).toBe('River')

    const { docs: signatures } = await payload.find({
      collection: 'petitionSignatures',
      overrideAccess: true,
      where: { petition: { equals: petition.id } },
    })

    expect(signatures).toHaveLength(1)
    expect(tenantID(signatures[0].tenant)).toBe(forest.id)
    expect(tenantID(signatures[0].contact)).toBe(forestContact?.id)
  })

  it('a repeat signature updates the existing contact in that organisation', async () => {
    const email = `repeat-${unique()}@example.com`
    const petition = await createPetition(river)

    for (const firstName of ['First', 'Second']) {
      const response = await endpoint('/petitions.createSignature')(
        await publicRequest({ data: { email, firstName }, petitionId: petition.id }),
      )
      expect(response.status).toBe(201)
    }

    const { docs: contacts } = await payload.find({
      collection: 'contacts',
      overrideAccess: true,
      where: { email: { equals: email } },
    })

    expect(contacts).toHaveLength(1)
    expect(contacts[0].firstName).toBe('Second')
  })

  it('accepts a signature from a user logged in to a different organisation', async () => {
    const email = `logged-in-${unique()}@example.com`
    const petition = await createPetition(river)

    // Forest's admin, whose cookie the same-domain frontend sends along.
    const response = await endpoint('/petitions.createSignature')(
      await adminRequest(SEED_TENANTS[0].admin, { data: { email }, petitionId: petition.id }),
    )

    expect(response.status).toBe(201)

    const { docs: signatures } = await payload.find({
      collection: 'petitionSignatures',
      overrideAccess: true,
      where: { petition: { equals: petition.id } },
    })

    expect(signatures).toHaveLength(1)
    expect(tenantID(signatures[0].tenant)).toBe(river.id)

    const contact = await payload.findByID({
      id: tenantID(signatures[0].contact) as number,
      collection: 'contacts',
      overrideAccess: true,
    })
    expect(tenantID(contact.tenant)).toBe(river.id)
  })
})

describe('multi-tenant broadcasts', () => {
  it("only goes to the broadcast's organisation's contacts", async () => {
    const suffix = unique()

    const forestContact = await createContact(forest, { email: `forest-${suffix}@example.com` })
    const riverContact = await createContact(river, { email: `river-${suffix}@example.com` })

    const broadcast = await payload.create({
      collection: 'broadcasts',
      data: {
        name: `Broadcast ${suffix}`,
        content: lexicalContent,
        fromAddress: 'dev@mobilizehub.com',
        fromName: 'Dev',
        subject: 'Hello',
        tenant: forest.id,
        to: 'all',
      } as never,
      overrideAccess: true,
    })

    const { totalDocs: forestAudience } = await payload.count({
      collection: 'contacts',
      overrideAccess: true,
      where: { and: [{ tenant: { equals: forest.id } }, { emailOptIn: { equals: true } }] },
    })

    const audience = await endpoint('/broadcast-audience')(
      await adminRequest(SEED_TENANTS[0].admin, { broadcastId: broadcast.id }),
    )
    expect(((await audience.json()) as { data: { count: number } }).data.count).toBe(
      forestAudience,
    )

    const send = await endpoint('/send-broadcast')(
      await adminRequest(SEED_TENANTS[0].admin, { broadcastId: broadcast.id }),
    )
    expect(send.status).toBe(200)

    const runTask = createSendBroadcastsTask(mobilizehubConfig).handler as (
      args: unknown,
    ) => Promise<unknown>

    for (let run = 0; run < 20; run++) {
      const current = await payload.findByID({
        id: broadcast.id,
        collection: 'broadcasts',
        overrideAccess: true,
      })

      if (current.status === 'sent') {
        break
      }

      await runTask({ req: await createPayloadRequest({ payload, user: null }) })
    }

    const { docs: jobs } = await payload.find({
      collection: 'payload-jobs',
      overrideAccess: true,
      pagination: false,
      where: { taskSlug: { equals: 'send-email' } },
    })

    const queuedContacts = jobs
      .map((job) => job.input as { broadcastId: unknown; contactId: unknown })
      .filter((input) => input.broadcastId === broadcast.id)
      .map((input) => input.contactId)

    expect(queuedContacts).toContain(forestContact.id)
    expect(queuedContacts).not.toContain(riverContact.id)

    const { totalDocs: outsideForest } = await payload.count({
      collection: 'contacts',
      overrideAccess: true,
      where: {
        and: [
          { id: { in: queuedContacts } },
          { tenant: { not_equals: forest.id } },
        ],
      },
    })
    expect(outsideForest).toBe(0)
  })

  it('sends an email when jobs run over REST with no user', async () => {
    const contact = await createContact(forest, { email: `rest-job-${unique()}@example.com` })

    const broadcast = await payload.create({
      collection: 'broadcasts',
      data: {
        name: `REST job ${unique()}`,
        content: lexicalContent,
        fromAddress: 'dev@mobilizehub.com',
        fromName: 'Dev',
        subject: 'Hello',
        tenant: forest.id,
        to: 'all',
      } as never,
      overrideAccess: true,
    })

    const runTask = createSendEmailTask(mobilizehubConfig).handler as (
      args: unknown,
    ) => Promise<unknown>

    // How `/api/payload-jobs/run` hands its request to each task when a cron
    // calls it with a secret.
    await runTask({
      input: { broadcastId: broadcast.id, contactId: contact.id },
      req: await createPayloadRequest({ payload, req: { payloadAPI: 'REST' }, user: null }),
    })

    const { docs: emails } = await payload.find({
      collection: 'emails',
      overrideAccess: true,
      where: { broadcast: { equals: broadcast.id } },
    })

    expect(emails).toHaveLength(1)
    expect(tenantID(emails[0].tenant)).toBe(forest.id)
  })

  it("won't let one organisation's admin act on another's broadcast", async () => {
    const broadcast = await payload.create({
      collection: 'broadcasts',
      data: {
        name: `Private ${unique()}`,
        content: lexicalContent,
        fromAddress: 'dev@mobilizehub.com',
        fromName: 'Dev',
        subject: 'Hello',
        tenant: forest.id,
        to: 'all',
      } as never,
      overrideAccess: true,
    })

    const response = await endpoint('/send-broadcast')(
      await adminRequest(SEED_TENANTS[1].admin, { broadcastId: broadcast.id }),
    )

    expect(response.status).toBe(404)

    const unchanged = await payload.findByID({
      id: broadcast.id,
      collection: 'broadcasts',
      overrideAccess: true,
    })
    expect(unchanged.status).toBe('draft')
  })
})

describe('multi-tenant payments', () => {
  it("records a Stripe payment against the donation's organisation", async () => {
    const suffix = unique()
    const email = `donor-${suffix}@example.com`

    const donation = await payload.create({
      collection: 'donations',
      data: {
        name: `Donation ${suffix}`,
        slug: `donation-${suffix}`,
        amounts: [{ amount: 25 }],
        contactFields,
        currency: 'NZD',
        defaultAmount: 25,
        status: 'published',
        tenant: river.id,
      } as never,
      overrideAccess: true,
    })

    const paymentIntentId = `pi_tenant_${suffix}`
    const req = await signedStripeRequest(
      payload,
      stripeEvent('payment_intent.succeeded', {
        id: paymentIntentId,
        amount_received: 2500,
        created: Math.floor(Date.now() / 1000),
        currency: 'nzd',
        metadata: {
          contact_email: email,
          mobilizehub_donation: String(donation.id),
          mobilizehub_tenant: JSON.stringify(river.id),
        },
        object: 'payment_intent',
      }),
    )

    // Stripe's webhook arrives over REST with nobody logged in.
    req.payloadAPI = 'REST'

    const response = await endpoint('/webhooks/stripe')(req)
    expect(response.status).toBe(200)

    const {
      docs: [transaction],
    } = await payload.find({
      collection: 'transactions',
      overrideAccess: true,
      where: { stripePaymentIntentId: { equals: paymentIntentId } },
    })

    expect(tenantID(transaction?.tenant)).toBe(river.id)

    const contact = await payload.findByID({
      id: tenantID(transaction?.contact) as number,
      collection: 'contacts',
      overrideAccess: true,
    })

    expect(contact.email).toBe(email)
    expect(tenantID(contact.tenant)).toBe(river.id)
  })
})

describe('multi-tenant memberships', () => {
  it("makes a monthly donor a member in the donation's organisation", async () => {
    const suffix = unique()
    const email = `member-${suffix}@example.com`
    const subscription = `sub_tenant_${suffix}`

    const membership = await payload.create({
      collection: 'memberships',
      data: { name: `Member ${suffix}`, tenant: river.id },
      overrideAccess: true,
    })
    const donation = await payload.create({
      collection: 'donations',
      data: {
        name: `Donation ${suffix}`,
        slug: `donation-${suffix}`,
        contactFields,
        currency: 'NZD',
        defaultFrequency: 'monthly',
        frequencies: ['monthly'],
        membership: membership.id,
        status: 'published',
        tenant: river.id,
      } as never,
      overrideAccess: true,
    })

    const stripe = await getStripe(mobilizehubConfig.payments!)
    const invoicePayments = vi
      .spyOn(stripe.invoicePayments, 'list')
      .mockResolvedValue({ data: [] } as never)
    const now = Math.floor(Date.now() / 1000)

    try {
      const req = await signedStripeRequest(
        payload,
        stripeEvent('invoice.paid', {
          id: `in_tenant_${suffix}`,
          amount_paid: 1000,
          billing_reason: 'subscription_create',
          created: now,
          currency: 'nzd',
          lines: { data: [{ period: { end: now + 30 * 24 * 60 * 60, start: now } }] },
          object: 'invoice',
          parent: {
            type: 'subscription_details',
            subscription_details: {
              metadata: {
                contact_email: email,
                mobilizehub_donation: String(donation.id),
                mobilizehub_frequency: 'monthly',
                mobilizehub_tenant: JSON.stringify(river.id),
              },
              subscription,
            },
          },
          status_transitions: { paid_at: now },
        }),
      )

      // Stripe's webhook arrives over REST with nobody logged in.
      req.payloadAPI = 'REST'

      expect((await endpoint('/webhooks/stripe')(req)).status).toBe(200)

      const { docs: contacts } = await payload.find({
        collection: 'contacts',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })

      expect(contacts).toHaveLength(1)
      expect(tenantID(contacts[0].tenant)).toBe(river.id)

      const { docs: members } = await payload.find({
        collection: 'members',
        depth: 0,
        overrideAccess: true,
        where: { contact: { equals: contacts[0].id } },
      })

      expect(members).toMatchObject([{ membership: membership.id, status: 'active' }])
      expect(tenantID(members[0].tenant)).toBe(river.id)
    } finally {
      invoicePayments.mockRestore()
    }
  })
})
