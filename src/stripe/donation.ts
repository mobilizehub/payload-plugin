import type { PaymentIntent, Stripe, StripeElements } from '@stripe/stripe-js'

import type { Frequency } from '../payments/frequencies.js'
import type { CreatedPayment, PaymentArgs } from '../react/donate.js'

import { toMinorUnits } from '../helpers/currency.js'
import { createPayment } from '../react/donate.js'

/**
 * The fields of a donation the provider reads. A donation document from
 * the Local or REST API fits as it is.
 */
export type DonationDetails = {
  allowCustomAmount?: boolean | null
  amounts?: { amount: number }[] | null
  confirmationType?: 'message' | 'redirect' | null
  currency: string
  /**
   * The currency's decimals from the plugin config. Donation documents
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

export type PaymentStatus = 'failed' | 'idle' | 'processing' | 'submitting' | 'succeeded'

/**
 * The donation's currency, with the decimals the server converts amounts
 * with.
 */
export const currencyOf = (donation: DonationDetails): { code: string; decimals: number } => ({
  code: donation.currency,
  decimals: donation.currencyDecimals ?? 2,
})

/**
 * The amount to start with: the donation's default, otherwise its first
 * suggested amount.
 */
export const initialAmount = (donation: DonationDetails): number | undefined =>
  donation.defaultAmount ?? donation.amounts?.[0]?.amount ?? undefined

/**
 * The frequency to start with: the donation's default, otherwise its first.
 */
export const initialFrequency = (donation: DonationDetails): Frequency =>
  donation.defaultFrequency ?? donation.frequencies?.[0] ?? 'one-off'

/**
 * The amount for Elements, in the currency's smallest unit. Elements rejects
 * 0, and until the contact pays the amount only decides which payment
 * methods are shown.
 */
export const elementsAmount = (donation: DonationDetails, amount: number | undefined): number =>
  Math.max(1, toMinorUnits(amount ?? 0, currencyOf(donation).decimals))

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
  | { message: string; ok: false; payment?: CreatedPayment }
  /**
   * `payment` is set when Stripe declined the payment: confirm it again to
   * retry the same PaymentIntent.
   */
  | { ok: true; payment: CreatedPayment; status: PaymentIntent.Status }

/**
 * Pays with Stripe's "collect payment details before creating an
 * Intent" flow: checks the Payment Element's fields, starts the payment
 * (unless retrying `previous`), and confirms it on the page. Stripe only
 * leaves the page when the payment method needs it, such as 3-D Secure.
 */
export async function pay({
  elements,
  previous,
  returnUrl,
  stripe,
  ...args
}: {
  elements: StripeElements
  previous?: CreatedPayment
  returnUrl: string
  stripe: Stripe
} & PaymentArgs): Promise<PaymentOutcome> {
  const { error: detailsError } = await elements.submit()

  if (detailsError) {
    return { message: detailsError.message || 'Check your payment details', ok: false }
  }

  const payment = previous ?? (await createPayment(args))

  const { error, paymentIntent } = await stripe.confirmPayment({
    clientSecret: payment.clientSecret,
    confirmParams: { return_url: returnUrl },
    elements,
    redirect: 'if_required',
  })

  return error
    ? { message: error.message || 'Your payment could not be completed', ok: false, payment }
    : { ok: true, payment, status: paymentIntent.status }
}
