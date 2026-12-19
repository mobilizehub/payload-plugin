import type Stripe from 'stripe'

import { FUNDRAISER_METADATA_KEY } from '../metadata.js'

/**
 * The fundraiser's Stripe Product, which its monthly and yearly gifts
 * subscribe against, so the Dashboard groups them by page.
 *
 * Uses the saved Product while Stripe still has it and it's active.
 * Otherwise (none yet, deleted, archived, or saved with the other mode's
 * keys) it creates one named after the page. The caller saves a new ID on
 * the fundraiser.
 */
export async function fundraiserProduct(
  stripe: Stripe,
  fundraiser: { id: number | string; name: string; stripeProductId?: null | string },
): Promise<{ created: boolean; id: string }> {
  if (fundraiser.stripeProductId) {
    try {
      const product = await stripe.products.retrieve(fundraiser.stripeProductId)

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
    name: fundraiser.name,
    metadata: { [FUNDRAISER_METADATA_KEY]: String(fundraiser.id) },
  })

  return { id: product.id, created: true }
}
