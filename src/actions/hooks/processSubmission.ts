import type { CollectionBeforeChangeHook } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'
import type { ActionDefinition } from '../definitions.js'

import { getCollectionSlugs } from '../../utils/collection-slugs.js'
import { relationID } from '../definitions.js'

/**
 * Submission data keys that are copied onto the contact.
 */
const CONTACT_FIELD_MAP = [
  'email',
  'emailOptIn',
  'firstName',
  'lastName',
  'mobileNumber',
  'mobileOptIn',
  'address',
  'city',
  'state',
  'zip',
  'country',
] as const

type ContactFieldName = (typeof CONTACT_FIELD_MAP)[number]

/**
 * Extracts contact-related fields from submission data.
 */
function extractContactData(
  submissionData: Record<string, unknown>,
): Partial<Record<ContactFieldName, unknown>> {
  const contactData: Partial<Record<ContactFieldName, unknown>> = {}

  for (const field of CONTACT_FIELD_MAP) {
    if (submissionData[field] !== undefined) {
      contactData[field] = submissionData[field]
    }
  }

  return contactData
}

/**
 * Creates the hook that processes a new submission for an action.
 *
 * It:
 * 1. Creates or updates a contact from the submission data
 * 2. Applies the action's tags to the contact
 * 3. Links the submission to the contact by returning modified data
 *
 * Failures are logged, never thrown, so the submission is still saved.
 */
export const createProcessSubmissionHook = (
  pluginConfig: MobilizehubPluginConfig,
  action: ActionDefinition,
): CollectionBeforeChangeHook => {
  const contactsSlug = getCollectionSlugs(pluginConfig).contacts
  const { collectionSlug, noun, relationField, submissionNoun } = action

  return async ({ data, operation, req }) => {
    if (operation !== 'create') {
      return data
    }

    const { payload } = req
    const logger = payload.logger

    const submissionData = data.data as Record<string, unknown> | undefined

    if (!submissionData) {
      logger.warn(`The ${submissionNoun} has no data`)
      return data
    }

    const email = submissionData.email

    if (!email || typeof email !== 'string') {
      logger.info(`The ${submissionNoun} has no email, skipping contact creation`)
      return data
    }

    // Which part of processing is running, so a failure can be traced.
    let step = 'finding the contact'

    try {
      const contactData = extractContactData(submissionData)

      const existingContactResult = await payload.find({
        collection: contactsSlug,
        limit: 1,
        overrideAccess: true,
        req,
        where: { email: { equals: email } },
      })

      const existingContact = existingContactResult.docs[0] as { id: number | string } | undefined

      let contactId: number | string

      if (existingContact) {
        // Merge data, without overwriting with empty values
        const updateData: Record<string, unknown> = {}

        for (const [key, value] of Object.entries(contactData)) {
          if (value !== undefined && value !== null && value !== '') {
            updateData[key] = value
          }
        }

        step = 'updating the contact'

        await payload.update({
          id: existingContact.id,
          collection: contactsSlug,
          data: updateData,
          overrideAccess: true,
          req,
        })

        contactId = existingContact.id
        logger.info(`Updated contact ${contactId} from ${submissionNoun}`)
      } else {
        step = 'creating the contact'

        const newContact = await payload.create({
          collection: contactsSlug,
          data: contactData,
          overrideAccess: true,
          req,
        })

        contactId = newContact.id
        logger.info(`Created contact ${contactId} from ${submissionNoun}`)
      }

      const actionId = relationID(data[relationField])

      if (!actionId) {
        throw new Error(`The ${submissionNoun} has no ${noun}`)
      }

      step = `reading the ${noun}`

      const actionDoc = await payload.findByID({
        id: actionId,
        collection: collectionSlug,
        depth: 0,
        overrideAccess: true,
        req,
      })

      const actionTagIds = Array.isArray(actionDoc?.tags)
        ? (actionDoc.tags as unknown[]).map(relationID).filter((id) => id !== undefined)
        : []

      if (actionTagIds.length > 0) {
        step = "reading the contact's tags"

        const currentContact = await payload.findByID({
          id: contactId,
          collection: contactsSlug,
          depth: 0,
          overrideAccess: true,
          req,
        })

        const existingTagIds = ((currentContact.tags as unknown[]) || [])
          .map(relationID)
          .filter((id) => id !== undefined)

        const newTagIds = actionTagIds.filter((tagId) => !existingTagIds.includes(tagId))

        if (newTagIds.length > 0) {
          step = `applying the ${noun}'s tags to the contact`

          await payload.update({
            id: contactId,
            collection: contactsSlug,
            data: { tags: [...existingTagIds, ...newTagIds] },
            overrideAccess: true,
            req,
          })

          logger.info(`Applied ${newTagIds.length} new tags to contact ${contactId}`)
        } else {
          logger.info(`Contact ${contactId} already has all ${noun} tags`)
        }
      }

      return {
        ...data,
        contact: contactId,
      }
    } catch (error) {
      logger.error(
        {
          [`${noun}sCollection`]: collectionSlug,
          contactsCollection: contactsSlug,
          err: error,
          [noun]: data[relationField],
          step,
        },
        `The ${submissionNoun} was saved without a linked contact: failed while ${step}`,
      )

      return data
    }
  }
}
