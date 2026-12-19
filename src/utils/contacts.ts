import type { CollectionSlug, PayloadRequest } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'
import type { TenantId } from './tenant.js'

import { relationID } from '../actions/definitions.js'
import { CONTACT_FIELD_DEFINITIONS } from '../fields/contact-fields.js'
import { tenantData, withTenant } from './tenant.js'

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
 * In a multi-tenant install, contacts belong to one tenant: the same email in
 * two tenants is two contacts, and only the given tenant's is matched.
 *
 * @returns the contact's ID, and whether it was created
 */
export async function upsertContact(
  req: PayloadRequest,
  contactsSlug: CollectionSlug,
  submitted: { email: string } & Record<string, unknown>,
  tenant: { config: Pick<MobilizehubPluginConfig, 'tenants'>; id: TenantId | undefined },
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
    where: withTenant(tenant.config, { email: { equals: submitted.email } }, tenant.id),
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
    data: { ...contactData, ...tenantData(tenant.config, tenant.id) },
    overrideAccess: true,
    req,
  })

  return { id: created.id, created: true }
}

/**
 * The tag IDs on a document with a `tags` relationship, populated or not.
 */
export const tagIDs = (doc: null | Record<string, unknown> | undefined): (number | string)[] =>
  Array.isArray(doc?.tags)
    ? (doc.tags as unknown[]).map(relationID).filter((id) => id !== undefined)
    : []

/**
 * Adds tags to a contact, keeping the ones they have.
 *
 * @returns the tags that were new to the contact
 */
export async function addContactTags(
  req: PayloadRequest,
  contactsSlug: CollectionSlug,
  contactId: number | string,
  tags: (number | string)[],
): Promise<(number | string)[]> {
  if (!tags.length) {
    return []
  }

  const contact = await req.payload.findByID({
    id: contactId,
    collection: contactsSlug,
    depth: 0,
    overrideAccess: true,
    req,
  })

  const existing = tagIDs(contact)
  const added = [...new Set(tags)].filter((tag) => !existing.includes(tag))

  if (added.length) {
    await req.payload.update({
      id: contactId,
      collection: contactsSlug,
      data: { tags: [...existing, ...added] },
      overrideAccess: true,
      req,
    })
  }

  return added
}
