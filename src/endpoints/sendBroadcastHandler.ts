import type { PayloadHandler, PayloadRequest } from 'payload'

import z from 'zod'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import { startSending } from '../utils/broadcasts.js'
import {
  type CollectionSlugOverrides,
  type CollectionSlugs,
  getCollectionSlugs,
} from '../utils/collection-slugs.js'
import { tenantField } from '../utils/tenant.js'

const SendBroadcastBodySchema = z.object({
  broadcastId: z.union([z.number(), z.string().min(1)]),
  /**
   * When to send, as an ISO date. Omit to send now.
   */
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
})

type Broadcast = {
  [key: string]: unknown
  id: number | string
  status?: string
  tags?: unknown
  to?: null | string
}

/**
 * Fetches a broadcast by ID, or null if it doesn't exist.
 *
 * In a multi-tenant install the logged-in user's access applies, so nobody can
 * act on another tenant's broadcast by guessing its ID.
 */
export async function findBroadcast(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  config: Pick<MobilizehubPluginConfig, 'tenants'>,
  broadcastId: number | string,
): Promise<Broadcast | null> {
  const broadcast = await req.payload.findByID({
    id: broadcastId,
    collection: slugs.broadcasts,
    depth: 0,
    disableErrors: true,
    overrideAccess: !tenantField(config),
    req,
  })

  return (broadcast) ?? null
}

/**
 * Creates the send-broadcast endpoint handler.
 *
 * Sends a draft broadcast now, or schedules it when `scheduledAt` is in the
 * future. Sending moves it to 'sending'; the send-broadcasts job then queues
 * its emails, and starts scheduled broadcasts once they're due.
 */
export const sendBroadcastHandler = (
  pluginConfig: CollectionSlugOverrides & Pick<MobilizehubPluginConfig, 'tenants'>,
): PayloadHandler => {
  const slugs = getCollectionSlugs(pluginConfig)

  return async (req) => {
    const { payload } = req
    const logger = payload.logger

    if (!req.user) {
      return errorResponse(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 401)
    }

    if (!req.json) {
      return errorResponse(ErrorCodes.BAD_REQUEST, 'No JSON body provided', 400)
    }

    try {
      const parsed = SendBroadcastBodySchema.safeParse(await req.json())

      if (!parsed.success) {
        const message = parsed.error.issues[0]?.message || 'Invalid request body'
        return errorResponse(ErrorCodes.BAD_REQUEST, message, 400)
      }

      const { broadcastId, scheduledAt } = parsed.data
      const broadcast = await findBroadcast(req, slugs, pluginConfig, broadcastId)

      if (!broadcast) {
        return errorResponse(ErrorCodes.BROADCAST_NOT_FOUND, 'Broadcast not found', 404)
      }

      if (broadcast.status !== 'draft') {
        return errorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Only a draft broadcast can be sent or scheduled',
          400,
        )
      }

      if (scheduledAt && new Date(scheduledAt).getTime() > Date.now()) {
        await payload.update({
          id: broadcast.id,
          collection: slugs.broadcasts,
          data: { scheduledAt, status: 'scheduled' },
          overrideAccess: true,
          req,
        })

        logger.info(`Broadcast ${broadcast.id} scheduled for ${scheduledAt}`)

        return successResponse({ message: 'Broadcast scheduled', scheduledAt }, 200)
      }

      const contactsCount = await startSending(req, slugs, pluginConfig, broadcast)

      logger.info(`Broadcast ${broadcast.id} queued for sending to ${contactsCount} contacts`)

      return successResponse({ contactsCount, message: 'Broadcast queued for sending' }, 200)
    } catch (err) {
      logger.error(err, 'Error occurred while queueing broadcast')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Error queueing broadcast', 500)
    }
  }
}
