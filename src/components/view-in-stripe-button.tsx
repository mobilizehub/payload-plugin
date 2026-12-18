'use client'

import { Button, useDocumentInfo } from '@payloadcms/ui'
import React from 'react'

import type { StripeMode } from '../payments/stripe/client.js'

/**
 * A "View in Stripe" button for a transaction's header, opening its payment
 * in the Stripe Dashboard. Hidden for transactions without one.
 */
export const ViewInStripeButton: React.FC<{
  /**
   * Test or live, from the secret key, so the button opens the matching
   * Dashboard.
   */
  mode: StripeMode
}> = ({ mode }) => {
  const { initialData } = useDocumentInfo()
  const id = initialData?.stripePaymentIntentId

  if (typeof id !== 'string' || !id) {
    return null
  }

  return (
    <Button
      buttonStyle="secondary"
      el="anchor"
      newTab
      size="medium"
      url={`https://dashboard.stripe.com${mode === 'test' ? '/test' : ''}/payments/${encodeURIComponent(id)}`}
    >
      View in Stripe
    </Button>
  )
}
