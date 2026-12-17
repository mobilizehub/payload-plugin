import type { PayloadHandler } from 'payload'

import type { PaymentsPluginConfig } from '../payments/types.js'

import {
  handleStripeEvent,
  StripeSignatureError,
  verifyStripeEvent,
} from '../payments/stripe/webhook.js'
import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'

/**
 * Receives Stripe's webhooks at `POST /api/webhooks/stripe`.
 *
 * Stripe redelivers any event that doesn't get a 2xx, so the status code is
 * how a handler asks for an event again, for example one that arrived before
 * the event it depends on.
 */
export const stripeWebhookHandler =
  (pluginConfig: PaymentsPluginConfig): PayloadHandler =>
  async (req) => {
    const { payments } = pluginConfig
    const { logger } = req.payload
    const { webhookSecret } = payments.stripe

    // A configuration problem, not a bad event: fail so Stripe keeps retrying
    // until the secret is set.
    if (!webhookSecret) {
      logger.error('Stripe webhook received, but payments.stripe.webhookSecret is not set')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Stripe webhook secret is not configured', 500)
    }

    let event

    try {
      event = await verifyStripeEvent(req, {
        ...payments,
        stripe: { ...payments.stripe, webhookSecret },
      })
    } catch (error) {
      if (error instanceof StripeSignatureError) {
        logger.warn(`Stripe webhook rejected: ${error.message}`)
        return errorResponse(ErrorCodes.BAD_REQUEST, error.message, 400)
      }
      throw error
    }

    try {
      const result = await handleStripeEvent(event, { pluginConfig, req })

      if (result && result.status >= 400) {
        return errorResponse(
          result.code ?? ErrorCodes.INTERNAL_ERROR,
          result.message ?? 'Stripe event could not be processed',
          result.status,
        )
      }

      return successResponse(result?.body ?? { received: true }, result?.status ?? 200)
    } catch (error) {
      logger.error({ id: event.id, type: event.type, err: error }, 'Stripe event failed')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Stripe event could not be processed', 500)
    }
  }
