import type { PayloadHandler, PayloadRequest } from 'payload'

import z from 'zod'

import type { Contact, UnsubscribeTokenRecord } from '../types/index.js'

import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import {
  type CollectionSlugOverrides,
  type CollectionSlugs,
  getCollectionSlugs,
} from '../utils/collection-slugs.js'
import { verifyUnsubscribeToken } from '../utils/unsubscribe-token.js'

/**
 * Schema for validating unsubscribe request body.
 */
const UnsubscribeBodySchema = z.object({
  token: z.string().min(1, { message: 'Token is required' }),
})

/**
 * Validates the request body against the schema.
 * Returns typed data on success, or error message on failure.
 */
function validateRequestBody(body: unknown) {
  const result = UnsubscribeBodySchema.safeParse(body)

  if (!result.success) {
    const firstError = result.error.issues[0]?.message || 'Invalid request body'
    return { error: firstError, success: false as const }
  }

  return { data: result.data, success: true as const }
}

type UnsubscribeEmail = {
  activity?: { type?: string }[] | null
  contact?: { id: number | string } | null | number | string
  id: number | string
  to: string
}

/**
 * Fetches an unsubscribe token record by ID.
 * Returns null if the record doesn't exist.
 *
 * depth 0 keeps `emailId` a raw ID; at the default depth Payload resolves the
 * relationship into the full email document, which cannot be used as a lookup ID.
 */
async function findUnsubscribeRecord(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  tokenId: string,
): Promise<null | UnsubscribeTokenRecord> {
  try {
    const record = await req.payload.findByID({
      id: tokenId,
      collection: slugs.emailUnsubscribeTokens,
      depth: 0,
      overrideAccess: true,
      req,
    })
    return record as null | UnsubscribeTokenRecord
  } catch {
    return null
  }
}

/**
 * Fetches an email document by ID, with its contact as a raw ID.
 * Returns null if the email doesn't exist.
 */
async function findEmailById(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  emailId: number | string,
): Promise<null | UnsubscribeEmail> {
  try {
    const email = await req.payload.findByID({
      id: emailId,
      collection: slugs.emails,
      depth: 0,
      overrideAccess: true,
      req,
    })
    return email as unknown as null | UnsubscribeEmail
  } catch {
    return null
  }
}

/**
 * Finds the contact the email was sent to.
 *
 * Uses the email's `contact` relationship, so the right contact opts out even
 * if their address has changed since. Emails without one fall back to the
 * address the email was sent to.
 */
async function findContactForEmail(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  email: UnsubscribeEmail,
): Promise<Contact | null> {
  const contactId = typeof email.contact === 'object' ? email.contact?.id : email.contact

  if (contactId !== undefined && contactId !== null) {
    const contact = await req.payload.findByID({
      id: contactId,
      collection: slugs.contacts,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })

    if (contact) {
      return contact as unknown as Contact
    }
  }

  const result = await req.payload.find({
    collection: slugs.contacts,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: {
      email: { equals: email.to },
    },
  })

  return (result.docs[0] as unknown as Contact) || null
}

/**
 * Sets a contact's emailOptIn to false to unsubscribe them from emails.
 */
async function unsubscribeContact(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  contactId: number | string,
): Promise<void> {
  await req.payload.update({
    id: contactId,
    collection: slugs.contacts,
    data: {
      emailOptIn: false,
    },
    overrideAccess: true,
    req,
  })
}

/**
 * Records the opt-out on the email as `unsubscribed` activity, once. This keeps
 * an audit trail of when a contact opted out and from which email, and sets
 * the email's status, which the broadcast metrics count.
 */
async function recordUnsubscribe(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  email: UnsubscribeEmail,
): Promise<void> {
  const activity = email.activity ?? []

  if (activity.some((entry) => entry?.type === 'unsubscribed')) {
    return
  }

  await req.payload.update({
    id: email.id,
    collection: slugs.emails,
    data: {
      activity: [...activity, { type: 'unsubscribed', timestamp: new Date().toISOString() }],
    },
    overrideAccess: true,
    req,
  })
}

/**
 * Creates the unsubscribe endpoint handler.
 *
 * Processes unsubscribe requests by validating a signed token, looking up
 * the associated email and contact, then setting the contact's emailOptIn
 * to false and recording the opt-out on the email. Links don't expire, so an
 * old email's link still works. Handles already-unsubscribed contacts
 * gracefully.
 */
export const unsubscribeHandler = (pluginConfig: CollectionSlugOverrides = {}): PayloadHandler => {
  const slugs = getCollectionSlugs(pluginConfig)

  return async (req) => {
    const { payload } = req
    const logger = payload.logger

    if (!req.json) {
      return errorResponse(ErrorCodes.BAD_REQUEST, 'No JSON body provided', 400)
    }

    try {
      const body = await req.json()

      const validation = validateRequestBody(body)
      if (!validation.success) {
        return errorResponse(ErrorCodes.VALIDATION_ERROR, validation.error, 400)
      }

      const { token } = validation.data

      const verificationResult = verifyUnsubscribeToken({ token })

      if (!verificationResult) {
        return errorResponse(ErrorCodes.TOKEN_INVALID, 'Invalid token', 400)
      }

      const { tokenId } = verificationResult

      const unsubscribeRecord = await findUnsubscribeRecord(req, slugs, tokenId)

      if (!unsubscribeRecord) {
        return errorResponse(ErrorCodes.TOKEN_INVALID, 'Invalid token', 400)
      }

      if (!unsubscribeRecord.emailId) {
        logger.error(`Unsubscribe record ${tokenId} has no emailId`)
        return errorResponse(ErrorCodes.VALIDATION_ERROR, 'Invalid unsubscribe record', 400)
      }

      const email = await findEmailById(req, slugs, unsubscribeRecord.emailId)

      if (!email) {
        logger.error(
          `Email ${unsubscribeRecord.emailId} not found for unsubscribe record ${tokenId}`,
        )
        return errorResponse(ErrorCodes.NOT_FOUND, 'Associated email not found', 404)
      }

      const contact = await findContactForEmail(req, slugs, email)

      if (!contact) {
        logger.error(`Contact not found for email ${email.id}`)
        return errorResponse(ErrorCodes.CONTACT_NOT_FOUND, 'Associated contact not found', 404)
      }

      if (contact.emailOptIn === false) {
        await recordUnsubscribe(req, slugs, email)
        logger.info(`Contact ${contact.id} (${email.to}) is already unsubscribed`)
        return successResponse({ message: 'Already unsubscribed' }, 200)
      }

      await unsubscribeContact(req, slugs, contact.id)
      await recordUnsubscribe(req, slugs, email)

      logger.info(`Contact ${contact.id} (${email.to}) successfully unsubscribed`)

      return successResponse({ message: 'Successfully unsubscribed' }, 200)
    } catch (error) {
      logger.error(error as Error, 'Error processing unsubscribe request')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Internal Server Error', 500)
    }
  }
}
