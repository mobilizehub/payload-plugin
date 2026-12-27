import type { CollectionSlug, Payload } from 'payload'

import type { Email, EmailOptIn, FirstName, LastName, Page, Zip } from './payload-types.js'

import { CONSTS } from './consts.js'
import { createTestContacts } from './helpers/createTestContacts.js'
import { devUser } from './helpers/credentials.js'

/**
 * Builds Lexical rich text from plain paragraphs.
 */
function richText(...paragraphs: string[]): RichText {
  return {
    root: {
      type: 'root',
      children: paragraphs.map((text) => ({
        type: 'paragraph',
        children: [
          { type: 'text', detail: 0, format: 0, mode: 'normal', style: '', text, version: 1 },
        ],
        direction: null,
        format: '' as const,
        indent: 0,
        textFormat: 0,
        textStyle: '',
        version: 1,
      })),
      direction: null,
      format: '' as const,
      indent: 0,
      version: 1,
    },
  } as unknown as RichText
}

type RichText = NonNullable<Page['blocks']>[number] extends infer B
  ? B extends { richText?: infer R }
    ? NonNullable<R>
    : never
  : never

const fromName = CONSTS.defaultFromName || 'MobilizeHub'
const fromAddress = CONSTS.defaultFromAddress || 'dev@mobilizehub.com'

// Autoresponses are off in the seed data, so a dev server without a working
// email provider doesn't queue failing jobs.
const autoresponse = { enabled: false, fromAddress, fromName }

type ContactField = Email | EmailOptIn | FirstName | LastName | Zip

const basicContactFields: ContactField[] = [
  { blockType: 'email', label: 'Email', required: true },
  { blockType: 'firstName', label: 'First name', required: true },
  { blockType: 'lastName', label: 'Last name', required: false },
  { blockType: 'emailOptIn', label: 'Keep me updated by email', required: false },
]

const contactFieldsWithZip: ContactField[] = [
  ...basicContactFields.slice(0, 3),
  { blockType: 'zip', label: 'Postcode', required: true },
  basicContactFields[3],
]

/**
 * Runs `create` only when the collection is empty, so restarting the dev
 * server doesn't duplicate seed data.
 */
async function seedIfEmpty(
  payload: Payload,
  collection: CollectionSlug,
  create: () => Promise<void>,
) {
  const { totalDocs } = await payload.count({ collection, overrideAccess: true })

  if (!totalDocs) {
    await create()
    payload.logger.info(`Seeded ${collection}`)
  }
}

async function seedUser(payload: Payload) {
  const { totalDocs } = await payload.count({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: devUser.email } },
  })

  if (!totalDocs) {
    await payload.create({ collection: 'users', data: devUser, overrideAccess: true })
  }
}

/**
 * Creates the seed tags if they're missing, and returns their IDs by name.
 */
async function seedTags(payload: Payload) {
  const names = ['Climate', 'Donors', 'Housing', 'Newsletter', 'Volunteers'] as const
  const ids = {} as Record<(typeof names)[number], number>

  for (const name of names) {
    const { docs } = await payload.find({
      collection: 'tags',
      limit: 1,
      overrideAccess: true,
      where: { name: { equals: name } },
    })

    ids[name] =
      docs[0]?.id ??
      (await payload.create({ collection: 'tags', data: { name }, overrideAccess: true })).id
  }

  return ids
}

type TagIds = Awaited<ReturnType<typeof seedTags>>

async function seedContacts(payload: Payload) {
  await seedIfEmpty(payload, 'contacts', async () => {
    for (const contact of createTestContacts()) {
      await payload.create({
        collection: 'contacts',
        data: { ...contact, emailOptIn: true },
        overrideAccess: true,
      })
    }
  })
}

async function seedBroadcast(payload: Payload) {
  await seedIfEmpty(payload, 'broadcasts', async () => {
    await payload.create({
      collection: 'broadcasts',
      data: {
        name: 'Newsletter #1',
        content: richText('Welcome to our newsletter'),
        fromAddress,
        fromName,
        subject: 'Welcome to our newsletter',
        to: 'all',
      },
      overrideAccess: true,
    })
  })
}

async function seedPages(payload: Payload) {
  await seedIfEmpty(payload, 'pages', async () => {
    const pages: (Partial<Pick<Page, 'status'>> & Pick<Page, 'blocks' | 'name' | 'slug'>)[] = [
      {
        name: 'Home',
        slug: 'home',
        blocks: [
          { blockType: 'hero', headline: 'Together we can win a fairer future' },
          {
            blockType: 'content',
            richText: richText(
              'We are a community of people working for climate action and secure, affordable homes.',
              'Sign a petition, write to a decision-maker, or join us as a volunteer.',
            ),
          },
        ],
      },
      {
        name: 'About us',
        slug: 'about',
        blocks: [
          { blockType: 'hero', headline: 'About us' },
          {
            blockType: 'content',
            richText: richText(
              'We started in 2019 as a handful of neighbours and now have thousands of contacts across the country.',
            ),
          },
        ],
      },
      {
        // The redirect target for the volunteer form.
        name: 'Thank you',
        slug: 'thank-you',
        blocks: [
          { blockType: 'hero', headline: 'Thank you!' },
          {
            blockType: 'content',
            richText: richText('We’ll be in touch soon with next steps.'),
          },
        ],
      },
      {
        name: 'Annual report (draft)',
        slug: 'annual-report',
        blocks: [{ blockType: 'hero', headline: 'Our year in review' }],
        status: 'draft',
      },
    ]

    for (const { status = 'published', ...page } of pages) {
      await payload.create({
        collection: 'pages',
        data: { ...page, publishedAt: new Date().toISOString(), status },
        overrideAccess: true,
      })
    }
  })
}

async function seedForms(payload: Payload, tags: TagIds) {
  await seedIfEmpty(payload, 'forms', async () => {
    await payload.create({
      collection: 'forms',
      data: {
        name: 'Volunteer sign-up',
        slug: 'volunteer',
        autoresponse,
        confirmationType: 'redirect',
        contactFields: contactFieldsWithZip,
        content: richText(
          'Volunteers are the heart of our campaigns. Tell us where you are and we’ll connect you with a local group.',
        ),
        headline: 'Volunteer with us',
        legend: 'Your details',
        status: 'published',
        submitButtonLabel: 'Sign me up',
        tags: [tags.Volunteers],
        url: '/thank-you',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'forms',
      data: {
        name: 'Newsletter sign-up',
        slug: 'newsletter',
        autoresponse,
        confirmationMessage: richText('Thanks! Look out for our next newsletter.'),
        confirmationType: 'message',
        contactFields: [
          { blockType: 'email', label: 'Email', required: true },
          { blockType: 'firstName', label: 'First name', required: false },
        ],
        headline: 'Get our newsletter',
        legend: 'Stay in the loop',
        status: 'published',
        submitButtonLabel: 'Subscribe',
        tags: [tags.Newsletter],
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'forms',
      data: {
        name: 'Event RSVP (draft)',
        slug: 'event-rsvp',
        autoresponse,
        confirmationMessage: richText('You’re on the list. See you there!'),
        confirmationType: 'message',
        contactFields: basicContactFields,
        headline: 'RSVP for the community meeting',
        status: 'draft',
        submitButtonLabel: 'RSVP',
      },
      overrideAccess: true,
    })
  })
}

async function seedPetitions(payload: Payload, tags: TagIds) {
  await seedIfEmpty(payload, 'petitions', async () => {
    await payload.create({
      collection: 'petitions',
      data: {
        name: 'Clean air for schools',
        slug: 'clean-air-schools',
        ask: 'Install air quality monitors at every school and stop idling outside school gates.',
        autoresponse,
        confirmationMessage: richText(
          'Thanks for signing! Share the petition with friends to help us reach our goal.',
        ),
        confirmationType: 'message',
        contactFields: contactFieldsWithZip,
        content: richText(
          'Children breathe dirty air every day at the school gate.',
          'Monitoring is the first step to fixing it.',
        ),
        goal: 5000,
        headline: 'Clean air for every school',
        legend: 'Add your name',
        status: 'published',
        submitButtonLabel: 'Sign the petition',
        tags: [tags.Climate],
        target: 'Minister of Education',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'petitions',
      data: {
        name: 'Rent freeze',
        slug: 'rent-freeze',
        ask: 'Freeze rents for two years while new public housing is built.',
        autoresponse,
        confirmationType: 'redirect',
        contactFields: basicContactFields,
        content: richText('Rents have risen faster than wages for a decade.'),
        goal: 10000,
        headline: 'Freeze rents now',
        legend: 'Sign the petition',
        status: 'published',
        submitButtonLabel: 'Sign',
        tags: [tags.Housing],
        target: 'Minister of Housing',
        url: '/thank-you',
      },
      overrideAccess: true,
    })
  })
}

async function seedLetters(payload: Payload, tags: TagIds) {
  await seedIfEmpty(payload, 'letters', async () => {
    await payload.create({
      collection: 'letters',
      data: {
        name: 'Letter to Joe Smith',
        slug: 'letter',
        autoresponse,
        body: 'Dear Joe Smith,\n\nI am writing to ask you to take action.',
        contactFields: [
          { blockType: 'email', label: 'Email', required: true },
          { blockType: 'firstName', label: 'First name', required: true },
          { blockType: 'lastName', label: 'Last name', required: false },
        ],
        email: 'joe-smith@example.com',
        goal: 500,
        headline: 'Tell Joe Smith to take action',
        legend: 'Send your letter',
        status: 'published',
        subject: 'Please take action',
        submitButtonLabel: 'Send letter',
        target: 'Joe Smith',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'letters',
      data: {
        name: 'Council housing letter',
        slug: 'council-housing',
        autoresponse,
        body:
          'Dear Mayor,\n\n' +
          'Our city needs more secure, affordable homes. Please commit to building 1,000 new council homes ' +
          'over the next five years.\n\nThank you.',
        confirmationMessage: richText('Your letter is on its way to the Mayor. Thank you!'),
        confirmationType: 'message',
        contactFields: contactFieldsWithZip,
        content: richText(
          'Write to the Mayor in two minutes. Edit the letter to make it your own.',
        ),
        editable: true,
        email: 'mayor@example.com',
        goal: 2000,
        headline: 'Write to the Mayor about housing',
        legend: 'Your letter',
        status: 'published',
        subject: 'Build more council homes',
        submitButtonLabel: 'Send my letter',
        tags: [tags.Housing],
        target: 'The Mayor',
      },
      overrideAccess: true,
    })
  })
}

async function seedDonations(payload: Payload, tags: TagIds) {
  await seedIfEmpty(payload, 'donations', async () => {
    const member = await payload.create({
      collection: 'memberships',
      data: { name: 'Member', description: 'Gives monthly or yearly.' },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'donations',
      data: {
        name: 'Fund the campaign',
        slug: 'fund-the-campaign',
        allowCustomAmount: true,
        amounts: [{ amount: 10 }, { amount: 25 }, { amount: 50 }, { amount: 100 }],
        autoresponse,
        confirmationMessage: richText(
          'Thank you! Your donation keeps our campaigns running.',
        ),
        confirmationType: 'message',
        contactFields: basicContactFields,
        content: richText(
          'We’re funded by people like you, not corporations.',
          'Every dollar goes towards organising for climate action and affordable homes.',
        ),
        currency: 'NZD',
        defaultAmount: 25,
        defaultFrequency: 'one-off',
        frequencies: ['one-off', 'monthly', 'yearly'],
        headline: 'Chip in to fund the campaign',
        legend: 'Your details',
        minimumAmount: 5,
        status: 'published',
        submitButtonLabel: 'Donate',
        tags: [tags.Donors],
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'donations',
      data: {
        name: 'Monthly donors',
        slug: 'monthly-donors',
        allowCustomAmount: true,
        amounts: [{ amount: 5 }, { amount: 10 }, { amount: 20 }, { amount: 50 }],
        autoresponse,
        confirmationMessage: richText(
          'Welcome aboard! Your regular donation helps us plan campaigns months ahead.',
        ),
        confirmationType: 'message',
        contactFields: basicContactFields,
        content: richText(
          'Regular donations let us plan ahead and keep organisers on the ground all year.',
          'Contact us to change or cancel your donation.',
        ),
        currency: 'NZD',
        defaultAmount: 10,
        defaultFrequency: 'monthly',
        frequencies: ['monthly', 'yearly'],
        headline: 'Become a monthly donor',
        legend: 'Your details',
        membership: member.id,
        minimumAmount: 3,
        status: 'published',
        submitButtonLabel: 'Give',
        tags: [tags.Donors],
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'donations',
      data: {
        name: 'Renters’ legal fund',
        slug: 'renters-legal-fund',
        allowCustomAmount: false,
        amounts: [{ amount: 20 }, { amount: 50 }, { amount: 150 }],
        autoresponse,
        confirmationType: 'redirect',
        contactFields: contactFieldsWithZip,
        content: richText(
          'Help renters fight unfair evictions in the Tenancy Tribunal.',
        ),
        currency: 'NZD',
        defaultAmount: 50,
        headline: 'Back renters in court',
        legend: 'Your details',
        minimumAmount: 20,
        status: 'published',
        submitButtonLabel: 'Give now',
        tags: [tags.Donors, tags.Housing],
        url: '/thank-you',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'donations',
      data: {
        name: 'Year-end appeal (draft)',
        slug: 'year-end-appeal',
        amounts: [{ amount: 30 }, { amount: 60 }, { amount: 120 }],
        autoresponse,
        confirmationMessage: richText('Thank you for giving before the year ends.'),
        confirmationType: 'message',
        contactFields: basicContactFields,
        currency: 'NZD',
        defaultAmount: 60,
        headline: 'Give before the year ends',
        status: 'draft',
        submitButtonLabel: 'Donate',
      },
      overrideAccess: true,
    })
  })
}

export const seed = async (payload: Payload) => {
  await seedUser(payload)
  await seedContacts(payload)
  await seedBroadcast(payload)

  const tags = await seedTags(payload)

  await seedPages(payload)
  await seedForms(payload, tags)
  await seedPetitions(payload, tags)
  await seedLetters(payload, tags)
  await seedDonations(payload, tags)
}
