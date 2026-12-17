import type { CollectionSlug, PayloadRequest } from 'payload'

import { CONTACT_FIELD_DEFINITIONS } from '../fields/contact-fields.js'

type ContactFieldName = (typeof CONTACT_FIELD_DEFINITIONS)[number]['name']

/**
 * The contact fields in submitted data, which are copied onto the contact.
 */
export function extractContactData(
  submitted: Record<string, unknown>,
): Partial<Record<ContactFieldName, unknown>> {
  const contactData: Partial<Record<ContactFieldName, unknown>> = {}

  for (const { name } of CONTACT_FIELD_DEFINITIONS) {
    if (submitted[name] !== undefined) {
      contactData[name] = submitted[name]
    }
  }

  return contactData
}

/**
 * Finds the contact with the submitted email and merges in the submitted
 * details, without overwriting anything with an empty value, or creates the
 * contact. Every action and payment links its contact this way.
 *
 * @returns the contact's ID, and whether it was created
 */
export async function upsertContact(
  req: PayloadRequest,
  contactsSlug: CollectionSlug,
  submitted: { email: string } & Record<string, unknown>,
): Promise<{ created: boolean; id: number | string }> {
  const { payload } = req
  const contactData = extractContactData(submitted)

  const {
    docs: [existing],
  } = await payload.find({
    collection: contactsSlug,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: { email: { equals: submitted.email } },
  })

  if (existing) {
    const updateData = Object.fromEntries(
      Object.entries(contactData).filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      ),
    )

    await payload.update({
      id: existing.id,
      collection: contactsSlug,
      data: updateData,
      overrideAccess: true,
      req,
    })

    return { id: existing.id, created: false }
  }

  const created = await payload.create({
    collection: contactsSlug,
    data: contactData,
    overrideAccess: true,
    req,
  })

  return { id: created.id, created: true }
}
