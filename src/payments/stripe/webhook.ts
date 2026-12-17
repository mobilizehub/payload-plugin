import type { PayloadRequest } from 'payload'
import type Stripe from 'stripe'

import type { PaymentsConfig, WebhookResult } from '../../types/index.js'
import type { PaymentsPluginConfig } from '../types.js'

import { recordDonationPayment } from '../recordPayment.js'
import { getStripe } from './client.js'

type StripeEventHandler<T extends Stripe.Event.Type> = (args: {
  event: Extract<Stripe.Event, { type: T }>
  pluginConfig: PaymentsPluginConfig
  req: PayloadRequest
}) => Promise<void | WebhookResult>

/**
 * The events the plugin acts on. Every other event is logged and ignored.
 * Connect Stripe (step 10) subscribes the webhook endpoint to exactly these.
 */
export const stripeEventHandlers: { [T in Stripe.Event.Type]?: StripeEventHandler<T> } = {
  'payment_intent.succeeded': async ({ event, pluginConfig, req }) => {
    const result = await recordDonationPayment(pluginConfig, req, event.data.object)

    req.payload.logger.info(
      { paymentIntent: event.data.object.id, ...result },
      result.recorded ? 'Donation recorded' : 'Payment not recorded',
    )
  },
}

/**
 * Thrown when a request isn't a genuine Stripe event: no signature, a body
 * that's been changed, or one signed with another secret.
 */
export class StripeSignatureError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'StripeSignatureError'
  }
}

/**
 * Checks the request's `Stripe-Signature` header against its raw body, and
 * returns the event it carries. The body must be read as text: re-serialised
 * JSON wouldn't match the signature.
 *
 * @throws {StripeSignatureError} if the event doesn't verify
 */
export async function verifyStripeEvent(
  req: PayloadRequest,
  payments: { stripe: { webhookSecret: string } } & PaymentsConfig,
): Promise<Stripe.Event> {
  const signature = req.headers.get('stripe-signature')

  if (!signature) {
    throw new StripeSignatureError('Missing Stripe-Signature header')
  }

  if (!req.text) {
    throw new StripeSignatureError('Request has no body')
  }

  const stripe = await getStripe(payments)

  try {
    return await stripe.webhooks.constructEventAsync(
      await req.text(),
      signature,
      payments.stripe.webhookSecret,
    )
  } catch (error) {
    throw new StripeSignatureError('Stripe signature did not verify', { cause: error })
  }
}

/**
 * Hands a verified event to its handler. Events without one are ignored.
 */
export async function handleStripeEvent(
  event: Stripe.Event,
  { pluginConfig, req }: { pluginConfig: PaymentsPluginConfig; req: PayloadRequest },
): Promise<void | WebhookResult> {
  const handler = stripeEventHandlers[event.type] as StripeEventHandler<typeof event.type> | undefined

  if (!handler) {
    req.payload.logger.info({ id: event.id, type: event.type }, 'Stripe event ignored')
    return
  }

  req.payload.logger.info({ id: event.id, type: event.type }, 'Stripe event received')

  return handler({ event, pluginConfig, req })
}
