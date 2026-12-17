'use client'

import { Elements, PaymentElement } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { useSearchParams } from 'next/navigation.js'
import {
  getDonationElementsOptions,
  getStripeRedirectStatus,
  useStripeDonation,
} from 'payload-plugin/stripe'
import React, { useState } from 'react'

import { type ContactField, ContactFields, fullWidth } from './ContactFields.js'

type Props = {
  allowCustomAmount: boolean
  amounts: number[]
  /**
   * The fundraiser's confirmation, rendered on the server, shown once the
   * payment succeeds.
   */
  confirmation: React.ReactNode
  contactFields: ContactField[]
  currency: string
  defaultAmount?: null | number
  id: number
  legend?: null | string
  minimumAmount?: null | number
  submitButtonLabel?: null | string
}

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY

// Loaded once, outside render, as Stripe recommends.
const stripePromise = publishableKey ? loadStripe(publishableKey) : null

const processingMessage = (
  <p role="status">
    Thank you! Your payment is processing. We’ll email you once it has gone through.
  </p>
)

/**
 * Lets the contact pick an amount, fill in their details and pay on the
 * page with the Payment Element.
 */
export function DonateForm(props: Props) {
  const { amounts, confirmation, currency, defaultAmount } = props
  const [amount, setAmount] = useState<number | undefined>(defaultAmount ?? amounts[0])
  const returned = getStripeRedirectStatus(useSearchParams())

  // Stripe sent the contact back after a payment method that left the page.
  if (returned === 'succeeded') {
    return <div role="status">{confirmation}</div>
  }

  if (returned === 'processing') {
    return processingMessage
  }

  if (!stripePromise) {
    return (
      <p role="alert">
        Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in dev/.env to take donations.
      </p>
    )
  }

  return (
    // The Payment Element is mounted before anything exists in Stripe, so it
    // needs the amount and currency, and follows them as they change.
    <Elements
      options={getDonationElementsOptions({ amount: amount ?? 0, currency })}
      stripe={stripePromise}
    >
      <PaymentForm
        {...props}
        amount={amount}
        returnedFailed={returned === 'failed'}
        setAmount={setAmount}
      />
    </Elements>
  )
}

function PaymentForm({
  id,
  allowCustomAmount,
  amount,
  amounts,
  confirmation,
  contactFields,
  currency,
  legend,
  minimumAmount,
  returnedFailed,
  setAmount,
  submitButtonLabel,
}: {
  amount: number | undefined
  returnedFailed: boolean
  setAmount: (amount: number | undefined) => void
} & Props) {
  const { donate, error, ready, result, submitting } = useStripeDonation()
  const [data, setData] = useState<Record<string, unknown>>({})
  const [amountError, setAmountError] = useState<null | string>(null)

  const format = (value: number) =>
    new Intl.NumberFormat(undefined, { currency, style: 'currency' }).format(value)

  const setValue = (key: string, value: unknown) => setData((prev) => ({ ...prev, [key]: value }))

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()

    if (!amount) {
      setAmountError('Choose an amount')
      return
    }

    setAmountError(null)

    // Leaves the page only if the payment method needs it, e.g. 3-D Secure.
    // If the fundraiser redirects on success, the hook goes there.
    await donate({ amount, data, fundraiserId: id })
  }

  if (result) {
    return result.status === 'processing' ? (
      processingMessage
    ) : (
      <div role="status">{confirmation}</div>
    )
  }

  const message =
    amountError || error || (returnedFailed ? 'Your payment didn’t go through. Please try again.' : null)

  return (
    <form onSubmit={handleSubmit}>
      <fieldset style={{ display: 'grid', gap: 12 }}>
        {legend && <legend>{legend}</legend>}

        <div role="radiogroup" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {amounts.map((option) => (
            <label key={option}>
              <input
                aria-label={format(option)}
                checked={amount === option}
                name="amount"
                onChange={() => setAmount(option)}
                type="radio"
              />{' '}
              {format(option)}
            </label>
          ))}
        </div>

        {allowCustomAmount && (
          <label>
            Other amount ({currency})
            <input
              aria-label={`Other amount (${currency})`}
              inputMode="decimal"
              min={minimumAmount ?? undefined}
              onChange={(e) => setAmount(e.target.value ? Number(e.target.value) : undefined)}
              step="any"
              style={fullWidth}
              type="number"
              value={amount !== undefined && !amounts.includes(amount) ? amount : ''}
            />
          </label>
        )}

        <ContactFields data={data} fields={contactFields} setValue={setValue} />

        <PaymentElement />

        {message && (
          <p role="alert" style={{ color: 'crimson' }}>
            {message}
          </p>
        )}

        <div>
          <button disabled={!ready || submitting} type="submit">
            {submitting
              ? 'Processing…'
              : `${submitButtonLabel || 'Donate'}${amount ? ` ${format(amount)}` : ''}`}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
