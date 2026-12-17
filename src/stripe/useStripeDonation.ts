'use client'

import type { PaymentIntent, Stripe, StripeElements } from '@stripe/stripe-js'

import { useElements, useStripe } from '@stripe/react-stripe-js'
import { useCallback, useRef, useState } from 'react'

import type { CreatedDonation, DonationArgs } from '../react/donate.js'

import { createDonation } from '../react/donate.js'
import { STRIPE_RETURN_PARAMS } from './elements.js'

/**
 * A donation the contact has paid, or started paying: a bank debit stays
 * `processing` until the money arrives. The payment is recorded once Stripe
 * confirms it.
 */
export type StripeDonationResult = {
  confirmation: CreatedDonation['confirmation']
  status: PaymentIntent.Status
}

export type ConfirmDonationOptions = {
  elements: StripeElements
  /**
   * Called with the fundraiser's redirect URL once the payment succeeds.
   * Defaults to navigating to it.
   */
  navigate?: (url: string) => void
  /**
   * The donation already started for the same details, after a declined
   * payment. It's confirmed again rather than starting another.
   */
  previous?: CreatedDonation
  /**
   * Where Stripe returns the contact if the payment method has to leave the
   * page. Defaults to the current page.
   */
  returnUrl?: string
  stripe: Stripe
}

/**
 * Thrown when Stripe declines or can't take the payment. The donation can be
 * retried with the same PaymentIntent.
 */
export class DonationPaymentError extends Error {
  constructor(
    message: string,
    readonly donation: CreatedDonation,
  ) {
    super(message)
    this.name = 'DonationPaymentError'
  }
}

const currentPage = (): string => {
  const url = new URL(window.location.href)

  for (const param of STRIPE_RETURN_PARAMS) {
    url.searchParams.delete(param)
  }

  return url.toString()
}

/**
 * Takes a donation with the Payment Element, following Stripe's "collect
 * payment details before creating an Intent" flow:
 *
 * 1. `elements.submit()` checks the payment details.
 * 2. `createDonation` starts the PaymentIntent, unless `previous` is given.
 * 3. `stripe.confirmPayment()` takes the payment. It only leaves the page
 *    when the payment method needs it, such as 3-D Secure; Stripe then
 *    returns the contact to `returnUrl` with `redirect_status` (see
 *    `getStripeRedirectStatus`).
 *
 * @throws DonationPaymentError if Stripe declines the payment, carrying the
 * donation to retry with
 * @throws Error with a message fit to show the contact for anything else
 */
export async function confirmStripeDonation({
  elements,
  navigate = (url) => {
    window.location.href = url
  },
  previous,
  returnUrl,
  stripe,
  ...args
}: ConfirmDonationOptions & DonationArgs): Promise<StripeDonationResult> {
  const { error: submitError } = await elements.submit()

  if (submitError) {
    throw new Error(submitError.message || 'Check your payment details')
  }

  const donation = previous ?? (await createDonation(args))

  const { error, paymentIntent } = await stripe.confirmPayment({
    clientSecret: donation.clientSecret,
    confirmParams: { return_url: returnUrl ?? currentPage() },
    elements,
    redirect: 'if_required',
  })

  if (error) {
    throw new DonationPaymentError(error.message || 'Your payment could not be completed', donation)
  }

  if (donation.confirmation.type === 'redirect' && donation.confirmation.redirect) {
    navigate(donation.confirmation.redirect)
  }

  return { confirmation: donation.confirmation, status: paymentIntent.status }
}

/**
 * Takes donations with the Payment Element, from inside Stripe's
 * `<Elements>`. Renders nothing: your form calls `donate` on submit and shows
 * `error`, `submitting` and `result` however it likes.
 *
 * After a decline, calling `donate` again with the same details retries the
 * same PaymentIntent. Changing the amount or the contact's details starts a
 * new one.
 *
 * @example
 * ```tsx
 * <Elements stripe={stripePromise} options={getDonationElementsOptions({ amount, currency })}>
 *   <DonationForm />
 * </Elements>
 *
 * function DonationForm() {
 *   const { donate, error, ready, result, submitting } = useStripeDonation()
 *
 *   if (result) return <p>Thank you!</p>
 *
 *   return (
 *     <form onSubmit={(e) => {
 *       e.preventDefault()
 *       void donate({ amount, data: { email }, fundraiserId })
 *     }}>
 *       <PaymentElement />
 *       {error && <p role="alert">{error}</p>}
 *       <button disabled={!ready || submitting}>Donate</button>
 *     </form>
 *   )
 * }
 * ```
 */
export function useStripeDonation(
  options: Pick<ConfirmDonationOptions, 'navigate' | 'returnUrl'> = {},
) {
  const { navigate, returnUrl } = options
  const stripe = useStripe()
  const elements = useElements()

  const [error, setError] = useState<null | string>(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<null | StripeDonationResult>(null)
  const declined = useRef<{ donation: CreatedDonation; key: string } | null>(null)

  const donate = useCallback(
    async (args: DonationArgs): Promise<null | StripeDonationResult> => {
      if (!stripe || !elements) {
        setError('Payments are still loading. Please try again.')
        return null
      }

      const key = JSON.stringify(args)
      const previous = declined.current?.key === key ? declined.current.donation : undefined

      setError(null)
      setSubmitting(true)

      try {
        const donation = await confirmStripeDonation({
          ...args,
          elements,
          navigate,
          previous,
          returnUrl,
          stripe,
        })

        declined.current = null
        setResult(donation)

        return donation
      } catch (err) {
        if (err instanceof DonationPaymentError) {
          declined.current = { donation: err.donation, key }
        }

        setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')

        return null
      } finally {
        setSubmitting(false)
      }
    },
    [elements, navigate, returnUrl, stripe],
  )

  return {
    donate,
    error,
    /**
     * Whether Stripe.js and Elements have loaded.
     */
    ready: Boolean(stripe && elements),
    result,
    submitting,
  }
}
