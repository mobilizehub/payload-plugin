import type { PaymentIntent, Stripe, StripeElements } from '@stripe/stripe-js'

import type { Frequency } from '../payments/frequencies.js'
import type { CreatedDonation, DonationArgs } from '../react/donate.js'

import { toMinorUnits } from '../helpers/currency.js'
import { createDonation } from '../react/donate.js'

/**
 * The fields of a fundraiser the provider reads. A fundraiser document from
 * the Local or REST API fits as it is.
 */
export type FundraiserDetails = {
  allowCustomAmount?: boolean | null
  amounts?: { amount: number }[] | null
  confirmationType?: 'message' | 'redirect' | null
  currency: string
  /**
   * The currency's decimals from the plugin config. Fundraiser documents
   * include it.
   */
  currencyDecimals?: null | number
  defaultAmount?: null | number
  defaultFrequency?: Frequency | null
  frequencies?: Frequency[] | null
  id: number | string
  minimumAmount?: null | number
  /**
   * Where to send the contact once they've paid, when `confirmationType` is
   * 'redirect'.
   */
  url?: null | string
}

export type DonationStatus = 'failed' | 'idle' | 'processing' | 'submitting' | 'succeeded'

/**
 * The fundraiser's currency, with the decimals the server converts amounts
 * with.
 */
export const currencyOf = (fundraiser: FundraiserDetails): { code: string; decimals: number } => ({
  code: fundraiser.currency,
  decimals: fundraiser.currencyDecimals ?? 2,
})

/**
 * The amount to start with: the fundraiser's default, otherwise its first
 * suggested amount.
 */
export const initialAmount = (fundraiser: FundraiserDetails): number | undefined =>
  fundraiser.defaultAmount ?? fundraiser.amounts?.[0]?.amount ?? undefined

/**
 * The frequency to start with: the fundraiser's default, otherwise its first.
 */
export const initialFrequency = (fundraiser: FundraiserDetails): Frequency =>
  fundraiser.defaultFrequency ?? fundraiser.frequencies?.[0] ?? 'one-off'

/**
 * The amount for Elements, in the currency's smallest unit. Elements rejects
 * 0, and until the contact pays the amount only decides which payment
 * methods are shown.
 */
export const elementsAmount = (fundraiser: FundraiserDetails, amount: number | undefined): number =>
  Math.max(1, toMinorUnits(amount ?? 0, currencyOf(fundraiser).decimals))

/**
 * The query parameters Stripe adds when it returns the contact to the page.
 */
const STRIPE_RETURN_PARAMS = ['payment_intent', 'payment_intent_client_secret', 'redirect_status']

/**
 * The outcome Stripe adds to the page's URL when confirming a payment had to
 * leave it, for example for 3-D Secure. Undefined if the URL isn't a return
 * from Stripe.
 */
export function returnStatus(search: string): 'failed' | 'processing' | 'succeeded' | undefined {
  const status = new URLSearchParams(search).get('redirect_status')

  return status === 'succeeded' || status === 'processing' || status === 'failed'
    ? status
    : undefined
}

/**
 * The page's URL without Stripe's return parameters, for Stripe to return
 * the contact to.
 */
export function pageWithoutReturnParams(href: string): string {
  const url = new URL(href)

  for (const param of STRIPE_RETURN_PARAMS) {
    url.searchParams.delete(param)
  }

  return url.toString()
}

export type PaymentOutcome =
  | { donation: CreatedDonation; ok: true; status: PaymentIntent.Status }
  /**
   * `donation` is set when Stripe declined the payment: confirm it again to
   * retry the same PaymentIntent.
   */
  | { donation?: CreatedDonation; message: string; ok: false }

/**
 * Pays a donation with Stripe's "collect payment details before creating an
 * Intent" flow: checks the Payment Element's fields, starts the donation
 * (unless retrying `previous`), and confirms it on the page. Stripe only
 * leaves the page when the payment method needs it, such as 3-D Secure.
 */
export async function payDonation({
  elements,
  previous,
  returnUrl,
  stripe,
  ...args
}: {
  elements: StripeElements
  previous?: CreatedDonation
  returnUrl: string
  stripe: Stripe
} & DonationArgs): Promise<PaymentOutcome> {
  const { error: detailsError } = await elements.submit()

  if (detailsError) {
    return { message: detailsError.message || 'Check your payment details', ok: false }
  }

  const donation = previous ?? (await createDonation(args))

  const { error, paymentIntent } = await stripe.confirmPayment({
    clientSecret: donation.clientSecret,
    confirmParams: { return_url: returnUrl },
    elements,
    redirect: 'if_required',
  })

  return error
    ? { donation, message: error.message || 'Your payment could not be completed', ok: false }
    : { donation, ok: true, status: paymentIntent.status }
}
