'use client'

import type { Stripe, StripeElementsOptionsMode } from '@stripe/stripe-js'

import { Elements, useElements, useStripe } from '@stripe/react-stripe-js'
import React, { createContext, useContext, useEffect, useRef, useState } from 'react'

import type { Frequency } from '../payments/frequencies.js'
import type { CreatedPayment } from '../react/donate.js'
import type { DonationDetails, PaymentStatus } from './donation.js'

import { checkDonationAmount } from '../payments/amount.js'
import {
  currencyOf,
  elementsAmount,
  initialAmount,
  initialFrequency,
  pageWithoutReturnParams,
  pay,
  returnStatus,
} from './donation.js'

export type DonationContextValue = {
  /**
   * The amount chosen, in normal units (25 is $25). Undefined until one is
   * chosen, if the donation has no default.
   */
  amount: number | undefined
  /**
   * Why the chosen amount isn't allowed, or null. Checked as it changes,
   * with the same rules the server applies.
   */
  amountError: null | string
  /**
   * Checks the amount and payment details, starts the payment and confirms
   * it. After a decline, calling it again with the same details retries the
   * same payment. Follow the outcome with `status`.
   *
   * @param data - The contact's details from the donation's contact fields
   */
  donate: (data: Record<string, unknown>) => Promise<void>
  donation: DonationDetails
  /**
   * A message fit to show the contact, when `status` is 'failed'.
   */
  error: null | string
  /**
   * How often the contact gives, one of the donation's frequencies.
   */
  frequency: Frequency
  /**
   * Whether Stripe.js and Elements have loaded.
   */
  ready: boolean
  setAmount: (amount: number | undefined) => void
  setFrequency: (frequency: Frequency) => void
  /**
   * - 'idle': nothing tried yet
   * - 'submitting': checking, starting or confirming the payment
   * - 'succeeded': paid
   * - 'processing': paid with a method that clears later, such as a bank debit
   * - 'failed': declined or not allowed; see `error`. The contact can try again.
   */
  status: PaymentStatus
}

const DonationContext = createContext<DonationContextValue | null>(null)

type PaymentOptions = {
  /**
   * Called with the donation's redirect URL once the payment succeeds,
   * when its confirmation is set to redirect. Defaults to navigating to it.
   */
  navigate?: (url: string) => void
  /**
   * Where Stripe returns the contact if the payment method has to leave the
   * page. Defaults to the current page.
   */
  returnUrl?: string
}

export type DonationProviderProps = {
  children: React.ReactNode
  donation: DonationDetails
  /**
   * Extra Elements options, such as `appearance`. The mode, amount and
   * currency are set by the provider.
   */
  elementsOptions?: Omit<StripeElementsOptionsMode, 'amount' | 'currency' | 'mode'>
  /**
   * From `loadStripe(publishableKey)`, called once outside render.
   */
  stripe: null | Promise<null | Stripe> | Stripe
} & PaymentOptions

const RETURN_FAILED = 'Your payment didn’t go through. Please try again.'

const goTo = (url: string) => {
  window.location.href = url
}

/**
 * The payment state, inside `<Elements>` so it can use Stripe's hooks.
 */
function DonationState({
  amount,
  children,
  donation,
  frequency,
  navigate = goTo,
  returnUrl,
  setAmount,
  setFrequency,
}: {
  amount: number | undefined
  children: React.ReactNode
  donation: DonationDetails
  frequency: Frequency
  setAmount: (amount: number | undefined) => void
  setFrequency: (frequency: Frequency) => void
} & PaymentOptions) {
  const stripe = useStripe()
  const elements = useElements()
  const [status, setStatus] = useState<PaymentStatus>('idle')
  const [error, setError] = useState<null | string>(null)
  // A declined payment, so trying again with the same details confirms the
  // same PaymentIntent, as Stripe recommends.
  const declined = useRef<{ key: string; payment: CreatedPayment } | null>(null)

  const redirect =
    donation.confirmationType === 'redirect' && donation.url ? donation.url : undefined

  const paid = (paymentStatus: 'processing' | 'succeeded') => {
    setStatus(paymentStatus)

    if (redirect) {
      navigate(redirect)
    }
  }

  // Read after mounting, so the server and first client render agree.
  useEffect(() => {
    const returned = returnStatus(window.location.search)

    if (returned === 'failed') {
      setStatus('failed')
      setError(RETURN_FAILED)
    } else if (returned) {
      paid(returned)
    }
    // Only once, on the page Stripe returned the contact to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const amountError = checkDonationAmount(donation, amount, currencyOf(donation))

  // A new choice clears a failed attempt; the next one starts afresh.
  const startOver = () => {
    if (status === 'failed') {
      setError(null)
      setStatus('idle')
    }
  }

  const fail = (message: string) => {
    setError(message)
    setStatus('failed')
  }

  const donate = async (data: Record<string, unknown>) => {
    if (!stripe || !elements) {
      return fail('Payments are still loading. Please try again.')
    }

    if (amountError || amount === undefined) {
      return fail(amountError ?? 'Choose an amount')
    }

    setError(null)
    setStatus('submitting')

    try {
      const args = { amount, data, donationId: donation.id, frequency }
      const key = JSON.stringify(args)
      const outcome = await pay({
        ...args,
        elements,
        previous: declined.current?.key === key ? declined.current.payment : undefined,
        returnUrl: returnUrl ?? pageWithoutReturnParams(window.location.href),
        stripe,
      })

      if (!outcome.ok) {
        if (outcome.payment) {
          declined.current = { key, payment: outcome.payment }
        }

        return fail(outcome.message)
      }

      declined.current = null
      paid(outcome.status === 'processing' ? 'processing' : 'succeeded')
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }

  const value: DonationContextValue = {
    amount,
    amountError,
    donate,
    donation,
    error,
    frequency,
    ready: Boolean(stripe && elements),
    setAmount: (next) => {
      startOver()
      setAmount(next)
    },
    setFrequency: (next) => {
      startOver()
      setFrequency(next)
    },
    status,
  }

  return <DonationContext.Provider value={value}>{children}</DonationContext.Provider>
}

/**
 * Takes payments to one donation with the Payment Element. It mounts
 * Stripe's `<Elements>` and keeps its amount and currency in step with the
 * contact's choice, checks the amount, runs the payment, and reads the
 * outcome when Stripe sends the contact back. It renders no markup: read
 * everything with `useDonation` and draw the form your way, with Stripe's
 * `<PaymentElement />` inside it.
 *
 * @example
 * ```tsx
 * const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)
 *
 * <DonationProvider donation={donation} stripe={stripePromise}>
 *   <DonateForm />
 * </DonationProvider>
 *
 * function DonateForm() {
 *   const { amount, donate, error, ready, setAmount, status } = useDonation()
 *
 *   if (status === 'succeeded') return <p>Thank you!</p>
 *
 *   return (
 *     <form onSubmit={(e) => {
 *       e.preventDefault()
 *       void donate({ email })
 *     }}>
 *       …amount choices calling setAmount…
 *       <PaymentElement />
 *       {error && <p role="alert">{error}</p>}
 *       <button disabled={!ready || status === 'submitting'}>Donate</button>
 *     </form>
 *   )
 * }
 * ```
 */
export function DonationProvider({
  children,
  donation,
  elementsOptions,
  navigate,
  returnUrl,
  stripe,
}: DonationProviderProps) {
  const [amount, setAmount] = useState<number | undefined>(() => initialAmount(donation))
  const [frequency, setFrequency] = useState<Frequency>(() => initialFrequency(donation))

  return (
    <Elements
      options={{
        ...elementsOptions,
        amount: elementsAmount(donation, amount),
        currency: donation.currency.toLowerCase(),
        mode: frequency === 'one-off' ? 'payment' : 'subscription',
      }}
      stripe={stripe}
    >
      <DonationState
        amount={amount}
        donation={donation}
        frequency={frequency}
        navigate={navigate}
        returnUrl={returnUrl}
        setAmount={setAmount}
        setFrequency={setFrequency}
      >
        {children}
      </DonationState>
    </Elements>
  )
}

/**
 * Reads the payment state from the nearest `DonationProvider`.
 *
 * @throws Error if there's no `DonationProvider` above
 */
export function useDonation(): DonationContextValue {
  const value = useContext(DonationContext)

  if (!value) {
    throw new Error('useDonation must be used inside a DonationProvider')
  }

  return value
}
