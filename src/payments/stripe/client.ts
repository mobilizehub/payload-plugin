import type Stripe from 'stripe'

import type { PaymentsConfig } from '../../types/index.js'

type StripeConfig = Pick<PaymentsConfig, 'stripe'>

export type StripeMode = 'live' | 'test'

const clients = new Map<string, Stripe>()

/**
 * Whether the secret key is for live or test mode, read from its prefix
 * (`sk_live_`, `rk_live_`, `sk_test_` or `rk_test_`). Used to build links to
 * the matching Stripe Dashboard.
 */
export const stripeMode = ({ stripe }: StripeConfig): StripeMode =>
  /^[rs]k_live_/.test(stripe.secretKey) ? 'live' : 'test'

/**
 * The Stripe client for this config, created the first time it's needed.
 *
 * `stripe` is an optional peer dependency, so it's imported here rather than
 * at the top of the file. Sites without payments never load it, and building
 * the Payload config never touches it or the network.
 *
 * @throws if the `stripe` package isn't installed
 */
export async function getStripe({ stripe }: StripeConfig): Promise<Stripe> {
  const existing = clients.get(stripe.secretKey)

  if (existing) {
    return existing
  }

  let StripeClient: typeof Stripe

  try {
    StripeClient = (await import('stripe')).default
  } catch (error) {
    throw new Error('Payments need the `stripe` package. Install it with `pnpm add stripe`.', {
      cause: error,
    })
  }

  const client = new StripeClient(stripe.secretKey, {
    // The version this SDK's types describe, so the account's default API
    // version can't change what the plugin receives.
    apiVersion: StripeClient.API_VERSION,
    appInfo: { name: '@mobilizehub/payload-plugin' },
  })

  // Another call may have created one while the import was in flight.
  const raced = clients.get(stripe.secretKey)

  if (raced) {
    return raced
  }

  clients.set(stripe.secretKey, client)

  return client
}
