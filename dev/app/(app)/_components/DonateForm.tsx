'use client'

import { PaymentElement } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { type FundraiserDetails, FundraiserProvider, useFundraiser } from 'payload-plugin/stripe'
import React, { useState } from 'react'

import { type ContactField, ContactFields, fullWidth } from './ContactFields.js'

type Props = {
  /**
   * The fundraiser's confirmation, rendered on the server, shown once the
   * payment succeeds.
   */
  confirmation: React.ReactNode
  contactFields: ContactField[]
  fundraiser: FundraiserDetails
  legend?: null | string
  submitButtonLabel?: null | string
}

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY

// Loaded once, outside render, as Stripe recommends.
const stripePromise = publishableKey ? loadStripe(publishableKey) : null

// Hides Link, Stripe's "save my info for faster checkout".
const paymentElementOptions = { wallets: { link: 'never' } } as const

/**
 * Lets the contact pick an amount, fill in their details and pay on the
 * page with the Payment Element.
 */
export function DonateForm({ fundraiser, ...props }: Props) {
  if (!stripePromise) {
    return <p role="alert">Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in dev/.env to take donations.</p>
  }

  return (
    <FundraiserProvider fundraiser={fundraiser} stripe={stripePromise}>
      <PaymentForm {...props} />
    </FundraiserProvider>
  )
}

function PaymentForm({
  confirmation,
  contactFields,
  legend,
  submitButtonLabel,
}: Omit<Props, 'fundraiser'>) {
  const { amount, donate, error, fundraiser, ready, setAmount, status } = useFundraiser()
  const [data, setData] = useState<Record<string, unknown>>({})

  const amounts = (fundraiser.amounts ?? []).map((option) => option.amount)

  // A fixed locale, so the server and the browser format amounts the same way.
  const format = (value: number) =>
    new Intl.NumberFormat('en-NZ', { currency: fundraiser.currency, style: 'currency' }).format(
      value,
    )

  const setValue = (key: string, value: unknown) => setData((prev) => ({ ...prev, [key]: value }))

  if (status === 'succeeded') {
    return <div role="status">{confirmation}</div>
  }

  if (status === 'processing') {
    return (
      <p role="status">
        Thank you! Your payment is processing. We’ll email you once it has gone through.
      </p>
    )
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        // Leaves the page only if the payment method needs it, e.g. 3-D Secure.
        // If the fundraiser redirects on success, the provider goes there.
        void donate(data)
      }}
    >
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

        {fundraiser.allowCustomAmount !== false && (
          <label>
            Other amount ({fundraiser.currency})
            <input
              aria-label={`Other amount (${fundraiser.currency})`}
              inputMode="decimal"
              min={fundraiser.minimumAmount ?? undefined}
              onChange={(e) => setAmount(e.target.value ? Number(e.target.value) : undefined)}
              step="any"
              style={fullWidth}
              type="number"
              value={amount !== undefined && !amounts.includes(amount) ? amount : ''}
            />
          </label>
        )}

        <ContactFields data={data} fields={contactFields} setValue={setValue} />

        <PaymentElement options={paymentElementOptions} />

        {error && (
          <p role="alert" style={{ color: 'crimson' }}>
            {error}
          </p>
        )}

        <div>
          <button disabled={!ready || status === 'submitting'} type="submit">
            {status === 'submitting'
              ? 'Processing…'
              : `${submitButtonLabel || 'Donate'}${amount ? ` ${format(amount)}` : ''}`}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
