import type { StripeMode } from './client.js'

/**
 * The Dashboard page for each kind of Stripe ID, by its prefix.
 */
const PAGES: Record<string, string> = {
  ch: 'payments',
  cus: 'customers',
  in: 'invoices',
  pi: 'payments',
  price: 'prices',
  prod: 'products',
  re: 'refunds',
  sub: 'subscriptions',
  we: 'webhooks',
}

/**
 * A link to a Stripe object in the Dashboard, in test or live mode. IDs
 * without a page of their own, such as Checkout sessions (`cs_…`), link to a
 * Dashboard search for the ID.
 *
 * Kept free of the `stripe` package so admin components can use it.
 */
export function stripeDashboardUrl(id: string, mode: StripeMode): string {
  const base = `https://dashboard.stripe.com${mode === 'test' ? '/test' : ''}`
  const page = PAGES[id.slice(0, id.indexOf('_'))]

  return page
    ? `${base}/${page}/${encodeURIComponent(id)}`
    : `${base}/search?query=${encodeURIComponent(id)}`
}
