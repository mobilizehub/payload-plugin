const apiUrl = '/api/donations.createPayment'

export type PaymentArgs = {
  /**
   * In normal units, e.g. 25 for $25.
   */
  amount: number
  /**
   * The contact's details from the donation's contact fields; `email` is
   * required.
   */
  data: Record<string, unknown>
  /**
   * The donation's ID.
   */
  donationId: number | string
  /**
   * One of the donation's frequencies. Monthly and yearly start a Stripe
   * subscription.
   * @default 'one-off'
   */
  frequency?: 'monthly' | 'one-off' | 'yearly'
}

/**
 * A started payment, ready to be confirmed in the browser.
 */
export type CreatedPayment = {
  /**
   * The PaymentIntent's client secret, for Stripe's `confirmPayment`.
   */
  clientSecret: string
  /**
   * What to show once the payment succeeds: the donation's message, or
   * where to send the contact.
   */
  confirmation: {
    message?: unknown
    redirect?: string
    type: 'message' | 'redirect'
  }
}

type PaymentResponse = {
  data?: CreatedPayment
  error?: {
    code: string
    message: string
  }
  success: boolean
}

/**
 * Starts a payment to a donation and returns the client secret to confirm
 * it with, using Stripe's Payment Element. For monthly and yearly subscriptions it's
 * the subscription's first invoice, confirmed the same way. Nothing is recorded until
 * Stripe confirms the payment.
 *
 * Doesn't need Stripe's packages, so a site can confirm the payment however
 * it likes.
 *
 * @throws Error with the API's message if the payment can't be started,
 * e.g. an amount the donation doesn't allow
 *
 * @example
 * ```tsx
 * const { clientSecret, confirmation } = await createPayment({
 *   amount: 25,
 *   data: { email, firstName, lastName },
 *   donationId: donation.id,
 * })
 * const { error } = await stripe.confirmPayment({
 *   clientSecret,
 *   confirmParams: { return_url: window.location.href },
 *   elements,
 *   redirect: 'if_required',
 * })
 * ```
 */
export async function createPayment({
  amount,
  data,
  donationId,
  frequency,
}: PaymentArgs): Promise<CreatedPayment> {
  const response = await fetch(apiUrl, {
    body: JSON.stringify({ amount, data, donationId, frequency }),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
  })

  const result: PaymentResponse = await response.json()

  if (!result.success || !result.data) {
    throw new Error(result.error?.message || 'Payment failed')
  }

  return result.data
}
