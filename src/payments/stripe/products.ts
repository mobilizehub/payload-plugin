import type Stripe from 'stripe'

import { DONATION_METADATA_KEY } from '../metadata.js'

/**
 * The donation's Stripe Product, which its monthly and yearly subscriptions
 * subscribe against, so the Dashboard groups them by page.
 *
 * Uses the saved Product while Stripe still has it and it's active.
 * Otherwise (none yet, deleted, archived, or saved with the other mode's
 * keys) it creates one named after the page. The caller saves a new ID on
 * the donation.
 */
export async function donationProduct(
  stripe: Stripe,
  donation: { id: number | string; name: string; stripeProductId?: null | string },
): Promise<{ created: boolean; id: string }> {
  if (donation.stripeProductId) {
    try {
      const product = await stripe.products.retrieve(donation.stripeProductId)

      if (product.active) {
        return { id: product.id, created: false }
      }
    } catch (error) {
      if ((error as { code?: string })?.code !== 'resource_missing') {
        throw error
      }
    }
  }

  const product = await stripe.products.create({
    name: donation.name,
    metadata: { [DONATION_METADATA_KEY]: String(donation.id) },
  })

  return { id: product.id, created: true }
}
