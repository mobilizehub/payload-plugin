'use client'

import type { Stripe, StripeElementsOptionsMode } from '@stripe/stripe-js'

import { Elements } from '@stripe/react-stripe-js'
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import type { CreatedDonation } from '../react/donate.js'
import type { StripeRedirectStatus } from './elements.js'
import type { DonationStatus, FundraiserDetails } from './fundraiser.js'
import type { ConfirmDonationOptions, StripeDonationResult } from './useStripeDonation.js'

import { getDonationElementsOptions, getStripeRedirectStatus } from './elements.js'
import { checkDonationAmount, donationStatus, initialAmount } from './fundraiser.js'
import { useStripeDonation } from './useStripeDonation.js'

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
   * The fundraiser's confirmation, once a payment succeeds on the page.
   * Null after Stripe sends the contact back from another page: show the
   * fundraiser's own confirmation then.
   */
  confirmation: CreatedDonation['confirmation'] | null
  /**
   * Checks the amount and payment details, starts the donation and confirms
   * it. After a decline, calling it again with the same details retries the
   * same payment.
   *
   * @param data - The contact's details from the fundraiser's contact fields
   */
  donate: (data: Record<string, unknown>) => Promise<null | StripeDonationResult>
  /**
   * A message fit to show the contact, when `status` is 'failed'.
   */
  error: null | string
  fundraiser: FundraiserDetails
  /**
   * Whether Stripe.js and Elements have loaded.
   */
  ready: boolean
  setAmount: (amount: number | undefined) => void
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
} & Pick<ConfirmDonationOptions, 'navigate' | 'returnUrl'>

const RETURN_FAILED = 'Your payment didn’t go through. Please try again.'

function FundraiserState({
  amount,
  children,
  fundraiser,
  navigate,
  returnUrl,
  setAmount,
}: {
  amount: number | undefined
  children: React.ReactNode
  fundraiser: FundraiserDetails
  setAmount: (amount: number | undefined) => void
} & Pick<ConfirmDonationOptions, 'navigate' | 'returnUrl'>) {
  const {
    donate: confirmDonation,
    error: paymentError,
    ready,
    result,
    submitting,
  } = useStripeDonation({ navigate, returnUrl })
  const [returned, setReturned] = useState<StripeRedirectStatus | undefined>()
  const [checkError, setCheckError] = useState<null | string>(null)

  // Read after mounting, so the server and first client render agree.
  useEffect(() => {
    setReturned(getStripeRedirectStatus(window.location.search))
  }, [])

  const amountError = checkDonationAmount(fundraiser, amount)

  const donate = useCallback(
    async (data: Record<string, unknown>) => {
      setReturned(undefined)

      if (amountError || amount === undefined) {
        setCheckError(amountError)
        return null
      }

      setCheckError(null)

      return confirmDonation({ amount, data, fundraiserId: fundraiser.id })
    },
    [amount, amountError, confirmDonation, fundraiser.id],
  )

  const error = checkError ?? paymentError ?? (returned === 'failed' ? RETURN_FAILED : null)

  const value = useMemo<FundraiserContextValue>(
    () => ({
      amount,
      amountError,
      confirmation: result?.confirmation ?? null,
      donate,
      error,
      fundraiser,
      ready,
      setAmount: (next) => {
        setCheckError(null)
        setAmount(next)
      },
      status: donationStatus({
        error,
        result,
        returned,
        submitting,
      }),
    }),
    [
      amount,
      amountError,
      donate,
      error,
      fundraiser,
      ready,
      result,
      returned,
      setAmount,
      submitting,
    ],
  )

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

  return (
    <Elements
      options={{
        ...elementsOptions,
        ...getDonationElementsOptions({ amount: amount ?? 0, currency: fundraiser.currency }),
      }}
      stripe={stripe}
    >
      <FundraiserState
        amount={amount}
        fundraiser={fundraiser}
        navigate={navigate}
        returnUrl={returnUrl}
        setAmount={setAmount}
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
