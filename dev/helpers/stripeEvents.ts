import type { Payload, PayloadRequest } from 'payload'

import { createPayloadRequest } from 'payload'
import Stripe from 'stripe'

import { STRIPE_TEST_WEBHOOK_SECRET } from '../consts.js'

// Signing is done locally; this client never makes a request.
const stripe = new Stripe('sk_test_unset')

let sequence = 0

/**
 * A Stripe event of `type` wrapping `object`. Only the fields handlers read
 * need to be real; the rest are filled with plausible defaults.
 */
export const stripeEvent = <T extends Stripe.Event.Type>(
  type: T,
  object: Record<string, unknown>,
): Extract<Stripe.Event, { type: T }> =>
  ({
    id: `evt_test_${Date.now()}_${++sequence}`,
    type,
    api_version: Stripe.API_VERSION,
    created: Math.floor(Date.now() / 1000),
    data: { object },
    livemode: false,
    object: 'event',
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
  }) as unknown as Extract<Stripe.Event, { type: T }>

/**
 * A request carrying `event` as Stripe would send it, signed with the test
 * webhook secret, or with `secret` to forge one.
 */
export const signedStripeRequest = async (
  payload: Payload,
  event: Stripe.Event,
  { secret = STRIPE_TEST_WEBHOOK_SECRET }: { secret?: string } = {},
): Promise<PayloadRequest> => {
  const body = JSON.stringify(event)
  const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret })

  return createPayloadRequest({
    payload,
    req: {
      headers: new Headers({ 'content-type': 'application/json', 'stripe-signature': signature }),
      text: () => Promise.resolve(body),
    },
    user: null,
  })
}
