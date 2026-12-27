import type { Payload } from 'payload'

import { devUser } from '../dev/helpers/credentials.js'

/**
 * Builds Lexical rich text from plain paragraphs.
 */
const richText = (...paragraphs: string[]) => ({
  root: {
    type: 'root',
    children: paragraphs.map((text) => ({
      type: 'paragraph',
      children: [
        { type: 'text', detail: 0, format: 0, mode: 'normal', style: '', text, version: 1 },
      ],
      direction: null,
      format: '',
      indent: 0,
      textFormat: 0,
      textStyle: '',
      version: 1,
    })),
    direction: null,
    format: '',
    indent: 0,
    version: 1,
  },
})

const contactFields = [
  { blockType: 'email', label: 'Email', required: true },
  { blockType: 'firstName', label: 'First name', required: true },
  { blockType: 'lastName', label: 'Last name', required: false },
  { blockType: 'emailOptIn', label: 'Keep me updated by email', required: false },
]

/**
 * The seeded organisations. Both have a petition at `save-the-park`, to show
 * slugs are unique within an organisation rather than across the database.
 */
export const SEED_TENANTS = [
  { name: 'Forest Friends', slug: 'forest-friends', admin: 'forest@mobilizehub.com' },
  { name: 'River Keepers', slug: 'river-keepers', admin: 'river@mobilizehub.com' },
] as const

/**
 * Seeds the multi-tenant dev app once, on an empty database:
 *
 * - a super admin (`dev@mobilizehub.com` / `test`) who sees every organisation
 * - two organisations, each with an admin (password `test`) who sees only theirs
 * - per organisation: a home page, a tag, a `save-the-park` petition, a
 *   membership, and a donation whose monthly donors become members
 */
export async function seed(payload: Payload) {
  const { totalDocs } = await payload.count({ collection: 'tenants', overrideAccess: true })

  if (totalDocs) {
    return
  }

  await payload.create({
    collection: 'users',
    data: { ...devUser, superAdmin: true },
    overrideAccess: true,
  })

  for (const { name, slug, admin } of SEED_TENANTS) {
    const tenant = await payload.create({
      collection: 'tenants',
      data: { name, slug },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'users',
      data: { email: admin, password: devUser.password, tenants: [{ tenant: tenant.id }] },
      overrideAccess: true,
    })

    const tag = await payload.create({
      collection: 'tags',
      data: { name: 'Supporters', tenant: tenant.id },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'pages',
      data: {
        name,
        slug: 'home',
        body: richText(`Welcome to ${name}.`),
        status: 'published',
        tenant: tenant.id,
      } as never,
      overrideAccess: true,
    })

    await payload.create({
      collection: 'petitions',
      data: {
        name: 'Save the park',
        slug: 'save-the-park',
        contactFields,
        content: richText(`${name} is asking the council to protect our local park.`),
        headline: `${name}: save the park`,
        status: 'published',
        submitButtonLabel: 'Sign',
        tags: [tag.id],
        target: 'The Council',
        tenant: tenant.id,
      } as never,
      overrideAccess: true,
    })

    const member = await payload.create({
      collection: 'memberships',
      data: { name: 'Member', tenant: tenant.id },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'donations',
      data: {
        name: 'Fund the campaign',
        slug: 'fund-the-campaign',
        allowCustomAmount: true,
        amounts: [{ amount: 10 }, { amount: 25 }, { amount: 50 }],
        confirmationType: 'message',
        contactFields,
        content: richText(`Every dollar goes to ${name}.`),
        currency: 'NZD',
        defaultAmount: 25,
        frequencies: ['one-off', 'monthly'],
        headline: `Chip in to ${name}`,
        membership: member.id,
        minimumAmount: 5,
        status: 'published',
        submitButtonLabel: 'Donate',
        tags: [tag.id],
        tenant: tenant.id,
      } as never,
      overrideAccess: true,
    })

    payload.logger.info(`Seeded tenant ${slug}`)
  }
}
