/**
 * The Elements options for a donation, for `<Elements options={...}>`.
 *
 * The Payment Element is mounted before anything exists in Stripe, so it
 * needs the mode, amount and currency up front. Update them as the contact
 * changes the amount; merge in your own `appearance` and other options.
 *
 * @param args.amount - In normal units, e.g. 25 for $25
 * @param args.currency - ISO 4217 code, e.g. 'NZD'
 */
export function getDonationElementsOptions({ amount, currency }: { amount: number; currency: string }): {
  amount: number
  currency: string
  mode: 'payment'
} {
  const decimals =
    new Intl.NumberFormat('en', { currency, style: 'currency' }).resolvedOptions()
      .maximumFractionDigits ?? 2

  return {
    // Elements rejects 0. Until the contact pays, the amount only decides
    // which payment methods are shown.
    amount: Math.max(1, Math.round(amount * 10 ** decimals)),
    currency: currency.toLowerCase(),
    mode: 'payment',
  }
}

export type StripeRedirectStatus = 'failed' | 'processing' | 'succeeded'

/**
 * The query parameters Stripe adds when it returns the contact to the page.
 */
export const STRIPE_RETURN_PARAMS = [
  'payment_intent',
  'payment_intent_client_secret',
  'redirect_status',
] as const

/**
 * Reads the outcome Stripe adds to the page's URL when confirming a payment
 * had to leave it, for example for 3-D Secure: 'succeeded', 'processing' or
 * 'failed'. Undefined if the URL isn't a return from Stripe.
 *
 * @example
 * ```tsx
 * const status = getStripeRedirectStatus(window.location.search)
 * ```
 */
export function getStripeRedirectStatus(
  search: Record<string, string | string[] | undefined> | string | URLSearchParams,
): StripeRedirectStatus | undefined {
  const status =
    typeof search === 'string' || search instanceof URLSearchParams
      ? new URLSearchParams(search).get('redirect_status')
      : search.redirect_status

  return status === 'succeeded' || status === 'processing' || status === 'failed'
    ? status
    : undefined
}
