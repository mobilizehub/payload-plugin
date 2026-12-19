import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import type { PayloadHandler } from 'payload'

import z from 'zod'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import { countAudience } from '../utils/broadcasts.js'
import { type CollectionSlugOverrides, getCollectionSlugs } from '../utils/collection-slugs.js'
import { formatFromAddress } from '../utils/email.js'
import { parseLexicalContent } from '../utils/lexical.js'
import { findBroadcast } from './sendBroadcastHandler.js'

const BroadcastIdSchema = z.object({
  broadcastId: z.union([z.number(), z.string().min(1)]),
})

/**
 * Reads and validates a JSON body, or returns an error response.
 */
async function readBody<T extends z.ZodType>(
  req: Parameters<PayloadHandler>[0],
  schema: T,
): Promise<{ data: z.infer<T> } | { response: Response }> {
  if (!req.user) {
    return { response: errorResponse(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 401) }
  }

  if (!req.json) {
    return { response: errorResponse(ErrorCodes.BAD_REQUEST, 'No JSON body provided', 400) }
  }

  const parsed = schema.safeParse(await req.json())

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || 'Invalid request body'
    return { response: errorResponse(ErrorCodes.BAD_REQUEST, message, 400) }
  }

  return { data: parsed.data }
}

/**
 * Cancels a broadcast. A scheduled broadcast goes back to draft; a sending
 * broadcast stops queuing and skips emails that haven't gone out yet.
 */
export const cancelBroadcastHandler = (
  pluginConfig: CollectionSlugOverrides & Pick<MobilizehubPluginConfig, 'tenants'>,
): PayloadHandler => {
  const slugs = getCollectionSlugs(pluginConfig)

  return async (req) => {
    try {
      const body = await readBody(req, BroadcastIdSchema)
      if ('response' in body) {
        return body.response
      }

      const broadcast = await findBroadcast(req, slugs, pluginConfig, body.data.broadcastId)

      if (!broadcast) {
        return errorResponse(ErrorCodes.BROADCAST_NOT_FOUND, 'Broadcast not found', 404)
      }

      let status: 'cancelled' | 'draft'

      if (broadcast.status === 'scheduled') {
        status = 'draft'
      } else if (broadcast.status === 'sending') {
        status = 'cancelled'
      } else {
        return errorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Only a scheduled or sending broadcast can be cancelled',
          400,
        )
      }

      await req.payload.update({
        id: broadcast.id,
        collection: slugs.broadcasts,
        data: { scheduledAt: null, status },
        overrideAccess: true,
        req,
      })

      req.payload.logger.info(`Broadcast ${broadcast.id} cancelled (now ${status})`)

      return successResponse({ status }, 200)
    } catch (err) {
      req.payload.logger.error(err, 'Error cancelling broadcast')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Error cancelling broadcast', 500)
    }
  }
}

/**
 * Returns how many contacts a broadcast would go to now.
 */
export const broadcastAudienceHandler = (
  pluginConfig: CollectionSlugOverrides & Pick<MobilizehubPluginConfig, 'tenants'>,
): PayloadHandler => {
  const slugs = getCollectionSlugs(pluginConfig)

  return async (req) => {
    try {
      const body = await readBody(req, BroadcastIdSchema)
      if ('response' in body) {
        return body.response
      }

      const broadcast = await findBroadcast(req, slugs, pluginConfig, body.data.broadcastId)

      if (!broadcast) {
        return errorResponse(ErrorCodes.BROADCAST_NOT_FOUND, 'Broadcast not found', 404)
      }

      const count = await countAudience(req, slugs, pluginConfig, broadcast)

      return successResponse({ count }, 200)
    } catch (err) {
      req.payload.logger.error(err, 'Error counting broadcast audience')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Error counting broadcast audience', 500)
    }
  }
}

const PreviewSchema = z.object({
  content: z.record(z.string(), z.unknown()).nullish(),
  fromAddress: z.string().nullish(),
  fromName: z.string().nullish(),
  previewText: z.string().nullish(),
  subject: z.string().nullish(),
})

/**
 * Renders unsaved broadcast fields with the site's email template, so the
 * admin can preview the email as it's edited.
 */
export const broadcastPreviewHandler = (
  pluginConfig: Pick<MobilizehubPluginConfig, 'email'>,
): PayloadHandler => {
  return async (req) => {
    try {
      const body = await readBody(req, PreviewSchema)
      if ('response' in body) {
        return body.response
      }

      const { content, fromAddress, fromName, previewText, subject } = body.data
      const { render } = pluginConfig.email(req)

      const parsed = content
        ? parseLexicalContent(content as unknown as SerializedEditorState, req.payload.config)
        : { html: '', markdown: '', plainText: '' }

      const html = await render({
        from: formatFromAddress(fromName || '', fromAddress || ''),
        html: parsed.html,
        markdown: parsed.markdown,
        plainText: parsed.plainText,
        previewText: previewText ?? undefined,
        subject: subject || '',
        to: '',
        token: '',
      })

      return successResponse({ html }, 200)
    } catch (err) {
      req.payload.logger.error(err, 'Error rendering broadcast preview')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Error rendering broadcast preview', 500)
    }
  }
}
