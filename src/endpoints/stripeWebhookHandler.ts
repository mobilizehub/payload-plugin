import type { PayloadHandler } from 'payload'
import type Stripe from 'stripe'

import type { PaymentsPluginConfig } from '../payments/config.js'

import { recordDonationPayment, recordInvoicePayment } from '../payments/recordPayment.js'
import { recordRefund } from '../payments/recordRefund.js'
import { recordSubscriptionChange } from '../payments/recordSubscription.js'
import { getStripe } from '../payments/stripe/client.js'
import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import { trustServerRequest } from '../utils/tenant.js'

/**
 * Receives Stripe's webhooks at `POST /api/webhooks/stripe`.
 *
 * The event is checked against its `Stripe-Signature` header, using the raw
 * body: re-serialised JSON wouldn't match. Stripe redelivers any event that
 * doesn't get a 2xx, so a failure here is retried.
 */
export const stripeWebhookHandler =
  (pluginConfig: PaymentsPluginConfig): PayloadHandler =>
  async (req) => {
    const { payments } = pluginConfig
    const { logger } = req.payload
    const { webhookSecret } = payments.stripe

    trustServerRequest(pluginConfig, req)

    // A configuration problem, not a bad event: fail so Stripe keeps retrying
    // until the secret is set.
    if (!webhookSecret) {
      logger.error('Stripe webhook received, but payments.stripe.webhookSecret is not set')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Stripe webhook secret is not configured', 500)
    }

    const signature = req.headers.get('stripe-signature')

    if (!signature || !req.text) {
      logger.warn('Stripe webhook rejected: no signature or body')
      return errorResponse(ErrorCodes.BAD_REQUEST, 'Missing Stripe-Signature header or body', 400)
    }

    const stripe = await getStripe(payments)
    let event: Stripe.Event

    try {
      event = await stripe.webhooks.constructEventAsync(await req.text(), signature, webhookSecret)
    } catch {
      logger.warn('Stripe webhook rejected: signature did not verify')
      return errorResponse(ErrorCodes.BAD_REQUEST, 'Stripe signature did not verify', 400)
    }

    try {
      if (event.type === 'payment_intent.succeeded') {
        const result = await recordDonationPayment(pluginConfig, req, event.data.object)

        logger.info(
          { id: event.id, paymentIntent: event.data.object.id, ...result },
          result.recorded ? 'Donation recorded' : 'Payment not recorded',
        )
      } else if (event.type === 'invoice.paid') {
        const result = await recordInvoicePayment(pluginConfig, req, event.data.object)

        logger.info(
          { id: event.id, invoice: event.data.object.id, ...result },
          result.recorded ? 'Recurring donation payment recorded' : 'Invoice not recorded',
        )
      } else if (event.type === 'charge.refunded') {
        const result = await recordRefund(
          pluginConfig,
          req,
          event.data.object,
          new Date(event.created * 1000),
        )

        logger.info(
          { id: event.id, charge: event.data.object.id, ...result },
          result.recorded ? 'Refund recorded' : 'Refund not recorded',
        )
      } else if (
        event.type === 'customer.subscription.updated' ||
        event.type === 'customer.subscription.deleted'
      ) {
        const result = await recordSubscriptionChange(
          pluginConfig,
          req,
          event.type,
          event.data.object,
          new Date(event.created * 1000),
        )

        logger.info(
          { id: event.id, subscription: event.data.object.id, ...result },
          result.recorded ? 'Recurring donation status recorded' : 'Subscription change not recorded',
        )
      } else {
        logger.info({ id: event.id, type: event.type }, 'Stripe event ignored')
      }

      return successResponse({ received: true })
    } catch (error) {
      logger.error({ id: event.id, type: event.type, err: error }, 'Stripe event failed')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Stripe event could not be processed', 500)
    }
  }
