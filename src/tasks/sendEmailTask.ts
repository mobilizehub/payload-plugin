import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import type { CollectionSlug, PayloadRequest, TaskConfig } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { EmailSendError } from '../adapters/resend-adapter.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { formatFromAddress } from '../utils/email.js'
import { parseLexicalContent } from '../utils/lexical.js'
import { tenantData, tenantOf, trustServerRequest } from '../utils/tenant.js'
import { generateUnsubscribeToken } from '../utils/unsubscribe-token.js'

/**
 * Checks if an email record already exists for a broadcast-contact pair.
 */
async function checkEmailExists(
  req: PayloadRequest,
  collection: string,
  broadcastId: number | string,
  contactId: number | string,
) {
  const { docs } = await req.payload.find({
    collection,
    limit: 1,
    overrideAccess: true,
    req,
    where: {
      and: [{ broadcast: { equals: broadcastId } }, { contact: { equals: contactId } }],
    },
  })

  return docs[0] ?? null
}

/**
 * Writes the unsubscribe token record unless it already exists.
 */
async function ensureUnsubscribeToken(
  req: PayloadRequest,
  collection: CollectionSlug,
  tokenId: string,
  emailId: number | string,
) {
  const existing = await req.payload.findByID({
    id: tokenId,
    collection,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  if (existing) {
    return
  }

  await req.payload.create({
    collection,
    data: { id: tokenId, emailId },
    overrideAccess: true,
    req,
  })
}

/**
 * Creates the send-email task configuration.
 *
 * Handles delivery of a single email for one contact within a broadcast.
 * Queued by the send-broadcasts task, one job per contact.
 */
export const createSendEmailTask = (pluginConfig: MobilizehubPluginConfig): TaskConfig => {
  const collections = getCollectionSlugs(pluginConfig)

  return {
    slug: 'send-email',
    handler: async ({ input, req }) => {
      const { payload } = req
      const logger = payload.logger

      trustServerRequest(pluginConfig, req)

      // IDs are numbers or strings (UUIDs), depending on the database's ID type.
      const { broadcastId, contactId } = input as {
        broadcastId: number | string
        contactId: number | string
      }

      const existingEmail = await checkEmailExists(req, collections.emails, broadcastId, contactId)

      // Anything past 'queued' has already been handed to the provider.
      if (existingEmail && existingEmail.status !== 'queued') {
        logger.info(
          `Email already sent for broadcast ${broadcastId}, contact ${contactId} ` +
            `(email ID: ${existingEmail.id}, status: ${existingEmail.status})`,
        )
        return { output: { success: true } }
      }

      const [contact, broadcast] = await Promise.all([
        payload.findByID({
          id: contactId,
          collection: collections.contacts,
          overrideAccess: true,
          req,
        }),
        payload.findByID({
          id: broadcastId,
          collection: collections.broadcasts,
          overrideAccess: true,
          req,
        }),
      ])

      if (!contact) {
        throw new Error(`Contact ${contactId} not found`)
      }
      if (!broadcast) {
        throw new Error(`Broadcast ${broadcastId} not found`)
      }

      // A cancelled broadcast stops here; emails already sent stay sent.
      if (broadcast.status === 'cancelled') {
        logger.info(`Broadcast ${broadcastId} was cancelled; skipping contact ${contactId}`)
        return { output: { success: false } }
      }

      const sender = pluginConfig.email({ payload })
      const fromAddress = formatFromAddress(broadcast.fromName, broadcast.fromAddress)

      const parsedContent = parseLexicalContent(
        broadcast.content as SerializedEditorState,
        payload.config,
      )

      // The link baked into already-rendered HTML has to keep resolving. The
      // regenerated token string carries a fresh timestamp, which is fine —
      // verification only checks the signature and age.
      const tokenId = existingEmail?.unsubscribeTokenId ?? crypto.randomUUID()
      const unsubscribeToken = generateUnsubscribeToken({ tokenId })

      let email = existingEmail

      if (!email) {
        // previewText reaches the inbox as a preheader in the rendered HTML; no
        // provider takes it as a field.
        const html = await sender.render({
          from: fromAddress,
          html: parsedContent.html,
          markdown: parsedContent.markdown,
          plainText: parsedContent.plainText,
          previewText: broadcast.previewText,
          subject: broadcast.subject,
          to: contact.email,
          token: unsubscribeToken,
        })

        try {
          email = await payload.create({
            collection: collections.emails,
            data: {
              broadcast: broadcast.id,
              contact: contact.id,
              from: fromAddress,
              html,
              idempotencyKey: crypto.randomUUID(),
              replyTo: broadcast.replyTo,
              status: 'queued',
              subject: broadcast.subject,
              to: contact.email,
              unsubscribeTokenId: tokenId,
              ...tenantData(pluginConfig, tenantOf(pluginConfig, broadcast)),
            },
            overrideAccess: true,
            req,
          })
        } catch (error) {
          // Another worker won the race on the unique (broadcast, contact) index.
          const raced = await checkEmailExists(req, collections.emails, broadcastId, contactId)
          if (!raced) {
            throw error
          }
          logger.info(`Lost create race for broadcast ${broadcastId}, contact ${contactId}`)
          return { output: { success: true } }
        }

        await payload.create({
          collection: collections.emailUnsubscribeTokens,
          data: { id: tokenId, emailId: email.id },
          overrideAccess: true,
          req,
        })
      } else {
        logger.info(`Resuming queued email ${email.id} for broadcast ${broadcastId}`)

        // The previous attempt may have died between the two creates above, or this
        // row may predate unsubscribeTokenId entirely.
        await ensureUnsubscribeToken(req, collections.emailUnsubscribeTokens, tokenId, email.id)

        if (!email.unsubscribeTokenId) {
          email = await payload.update({
            id: email.id,
            collection: collections.emails,
            data: { unsubscribeTokenId: tokenId },
            overrideAccess: true,
            req,
          })
        }
      }

      // A byte-identical payload under the same key turns a retry into a replay
      // rather than a 409.
      let result
      try {
        result = await sender.sendEmail({
          from: email.from,
          html: email.html,
          idempotencyKey: email.idempotencyKey ?? undefined,
          markdown: parsedContent.markdown,
          plainText: parsedContent.plainText,
          previewText: broadcast.previewText,
          replyTo: email.replyTo ?? undefined,
          subject: email.subject,
          to: email.to,
          token: unsubscribeToken,
        })
      } catch (error) {
        if (error instanceof EmailSendError && !error.retryable) {
          await payload.update({
            id: email.id,
            collection: collections.emails,
            data: {
              activity: [{ type: 'failed', timestamp: new Date().toISOString() }],
              status: 'failed',
            },
            overrideAccess: true,
            req,
          })
          logger.error(`Email ${email.id} failed permanently: ${error.message}`)
          return { output: { success: false } }
        }
        throw error
      }

      await payload.update({
        id: email.id,
        collection: collections.emails,
        data: {
          activity: [{ type: 'sent', timestamp: new Date().toISOString() }],
          providerId: result?.providerId,
          status: 'sent',
        },
        overrideAccess: true,
        req,
      })

      logger.info(`Sent email ${email.id} for broadcast ${broadcastId} to ${contact.email}`)

      return { output: { success: true } }
    },
    inputSchema: [
      // json rather than number, so UUID IDs work too
      { name: 'contactId', type: 'json', required: true },
      { name: 'broadcastId', type: 'json', required: true },
    ],
    outputSchema: [{ name: 'success', type: 'checkbox' }],
    retries: 3,
  }
}
