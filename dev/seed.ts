import type { Payload } from 'payload'

import { CONSTS } from './consts.js'
import { createTestContacts } from './helpers/createTestContacts.js'
import { devUser } from './helpers/credentials.js'

async function seedUser(payload: Payload) {
  const { totalDocs } = await payload.count({
    collection: 'users',
    overrideAccess: true,
    where: {
      email: {
        equals: devUser.email,
      },
    },
  })

  if (!totalDocs) {
    await payload.create({
      collection: 'users',
      data: devUser,
      overrideAccess: true,
    })
  }
}

async function seedContact(payload: Payload) {
  const { totalDocs } = await payload.count({
    collection: 'contacts',
    overrideAccess: true,
  })

  if (!totalDocs) {
    const contacts = createTestContacts()

    for (const contact of contacts) {
      await payload.create({
        collection: 'contacts',
        data: { ...contact, emailOptIn: true },
        overrideAccess: true,
      })
    }
  }
}

async function seedBroadcast(payload: Payload) {
  const { totalDocs } = await payload.count({
    collection: 'broadcasts',
    overrideAccess: true,
  })
  if (!totalDocs) {
    await payload.create({
      collection: 'broadcasts',
      data: {
        id: 1,
        name: 'Newsletter #1',
        content: {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [
                  {
                    type: 'text',
                    detail: 0,
                    format: 0,
                    mode: 'normal',
                    style: '',
                    text: 'Welcome to our newsletter',
                    version: 1,
                  },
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
        },
        fromAddress: CONSTS.defaultFromAddress,
        fromName: CONSTS.defaultFromName,
        previewText: null,
        replyTo: null,
        status: 'draft',
        subject: 'Welcome to our newsletter',
        tags: [],
        to: 'all',
      },
      overrideAccess: true,
    })
  }
}

async function seedLetter(payload: Payload) {
  const { totalDocs } = await payload.count({
    collection: 'letters',
    overrideAccess: true,
  })

  if (!totalDocs) {
    await payload.create({
      collection: 'letters',
      data: {
        name: 'Letter',
        slug: 'letter',
        body: 'Dear Joe Smith,\n\n' + 'I am writing to ask you to take action.',
        contactFields: [
          { blockType: 'email', label: 'Email', required: true },
          { blockType: 'firstName', label: 'First Name', required: true },
          { blockType: 'lastName', label: 'Last Name', required: false },
        ],
        email: 'joe-smith@example.com',
        goal: 500,
        headline: 'Tell Joe Smith to take action',
        legend: 'Send your letter',
        status: 'published',
        subject: 'Please take action',
        submitButtonLabel: 'Send Letter',
        target: 'Joe Smith',
      },
      overrideAccess: true,
    })
  }
}

export const seed = async (payload: Payload) => {
  await seedUser(payload)
  await seedContact(payload)
  await seedBroadcast(payload)
  await seedLetter(payload)
}
