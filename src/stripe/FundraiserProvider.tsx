'use client'

import type { Stripe, StripeElementsOptionsMode } from '@stripe/stripe-js'

import { Elements, useElements, useStripe } from '@stripe/react-stripe-js'
import React, { createContext, useContext, useEffect, useRef, useState } from 'react'

import type { Frequency } from '../payments/frequencies.js'
import type { CreatedDonation } from '../react/donate.js'
import type { DonationStatus, FundraiserDetails } from './fundraiser.js'

import { donationAmountError } from '../payments/amount.js'
import {
  currencyOf,
  elementsAmount,
  initialAmount,
  initialFrequency,
  pageWithoutReturnParams,
  payDonation,
  returnStatus,
} from './fundraiser.js'

export type FundraiserContextValue = {
  /**
   * The amount chosen, in normal units (25 is $25). Undefined until one is
   * chosen, if the fundraiser has no default.
   */
  amount: number | undefined
  /**
   * Why the chosen amount isn't allowed, or null. Checked as it changes,
   * with the same rules the server applies.
   */
  amountError: null | string
  /**
   * Checks the amount and payment details, starts the donation and confirms
   * it. After a decline, calling it again with the same details retries the
   * same payment. Follow the outcome with `status`.
   *
   * @param data - The contact's details from the fundraiser's contact fields
   */
  donate: (data: Record<string, unknown>) => Promise<void>
  /**
   * A message fit to show the contact, when `status` is 'failed'.
   */
  error: null | string
  /**
   * How often the contact gives, one of the fundraiser's frequencies.
   */
  frequency: Frequency
  fundraiser: FundraiserDetails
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
  status: DonationStatus
}

const FundraiserContext = createContext<FundraiserContextValue | null>(null)

type DonationOptions = {
  /**
   * Called with the fundraiser's redirect URL once the payment succeeds,
   * when its confirmation is set to redirect. Defaults to navigating to it.
   */
  navigate?: (url: string) => void
  /**
   * Where Stripe returns the contact if the payment method has to leave the
   * page. Defaults to the current page.
   */
  returnUrl?: string
}

export type FundraiserProviderProps = {
  children: React.ReactNode
  /**
   * Extra Elements options, such as `appearance`. The mode, amount and
   * currency are set by the provider.
   */
  elementsOptions?: Omit<StripeElementsOptionsMode, 'amount' | 'currency' | 'mode'>
  fundraiser: FundraiserDetails
  /**
   * From `loadStripe(publishableKey)`, called once outside render.
   */
  stripe: null | Promise<null | Stripe> | Stripe
} & DonationOptions

const RETURN_FAILED = 'Your payment didn’t go through. Please try again.'

const goTo = (url: string) => {
  window.location.href = url
}

/**
 * The donation state, inside `<Elements>` so it can use Stripe's hooks.
 */
function FundraiserState({
  amount,
  children,
  frequency,
  fundraiser,
  navigate = goTo,
  returnUrl,
  setAmount,
  setFrequency,
}: {
  amount: number | undefined
  children: React.ReactNode
  frequency: Frequency
  fundraiser: FundraiserDetails
  setAmount: (amount: number | undefined) => void
  setFrequency: (frequency: Frequency) => void
} & DonationOptions) {
  const stripe = useStripe()
  const elements = useElements()
  const [status, setStatus] = useState<DonationStatus>('idle')
  const [error, setError] = useState<null | string>(null)
  // A declined donation, so trying again with the same details confirms the
  // same PaymentIntent, as Stripe recommends.
  const declined = useRef<{ donation: CreatedDonation; key: string } | null>(null)

  const redirect =
    fundraiser.confirmationType === 'redirect' && fundraiser.url ? fundraiser.url : undefined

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

  const amountError = donationAmountError(fundraiser, amount, currencyOf(fundraiser))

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
      const args = { amount, data, frequency, fundraiserId: fundraiser.id }
      const key = JSON.stringify(args)
      const outcome = await payDonation({
        ...args,
        elements,
        previous: declined.current?.key === key ? declined.current.donation : undefined,
        returnUrl: returnUrl ?? pageWithoutReturnParams(window.location.href),
        stripe,
      })

      if (!outcome.ok) {
        if (outcome.donation) {
          declined.current = { donation: outcome.donation, key }
        }

        return fail(outcome.message)
      }

      declined.current = null
      paid(outcome.status === 'processing' ? 'processing' : 'succeeded')
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }

  const value: FundraiserContextValue = {
    amount,
    amountError,
    donate,
    error,
    frequency,
    fundraiser,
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

  return <FundraiserContext.Provider value={value}>{children}</FundraiserContext.Provider>
}

/**
 * Takes donations to one fundraiser with the Payment Element. It mounts
 * Stripe's `<Elements>` and keeps its amount and currency in step with the
 * contact's choice, checks the amount, runs the payment, and reads the
 * outcome when Stripe sends the contact back. It renders no markup: read
 * everything with `useFundraiser` and draw the form your way, with Stripe's
 * `<PaymentElement />` inside it.
 *
 * @example
 * ```tsx
 * const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)
 *
 * <FundraiserProvider fundraiser={fundraiser} stripe={stripePromise}>
 *   <DonateForm />
 * </FundraiserProvider>
 *
 * function DonateForm() {
 *   const { amount, donate, error, ready, setAmount, status } = useFundraiser()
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
export function FundraiserProvider({
  children,
  elementsOptions,
  fundraiser,
  navigate,
  returnUrl,
  stripe,
}: FundraiserProviderProps) {
  const [amount, setAmount] = useState<number | undefined>(() => initialAmount(fundraiser))
  const [frequency, setFrequency] = useState<Frequency>(() => initialFrequency(fundraiser))

  return (
    <Elements
      options={{
        ...elementsOptions,
        amount: elementsAmount(fundraiser, amount),
        currency: fundraiser.currency.toLowerCase(),
        mode: frequency === 'one-off' ? 'payment' : 'subscription',
      }}
      stripe={stripe}
    >
      <FundraiserState
        amount={amount}
        frequency={frequency}
        fundraiser={fundraiser}
        navigate={navigate}
        returnUrl={returnUrl}
        setAmount={setAmount}
        setFrequency={setFrequency}
      >
        {children}
      </FundraiserState>
    </Elements>
  )
}

/**
 * Reads the donation state from the nearest `FundraiserProvider`.
 *
 * @throws Error if there's no `FundraiserProvider` above
 */
export function useFundraiser(): FundraiserContextValue {
  const value = useContext(FundraiserContext)

  if (!value) {
    throw new Error('useFundraiser must be used inside a FundraiserProvider')
  }

  return value
}
