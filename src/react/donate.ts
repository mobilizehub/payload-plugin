const apiUrl = '/api/fundraisers.createDonation'

export type DonationArgs = {
  /**
   * In normal units, e.g. 25 for $25.
   */
  amount: number
  /**
   * The contact's details from the fundraiser's contact fields; `email` is
   * required.
   */
  data: Record<string, unknown>
  /**
   * One of the fundraiser's frequencies. Monthly and yearly start a Stripe
   * subscription.
   * @default 'one-off'
   */
  frequency?: 'monthly' | 'one-off' | 'yearly'
  /**
   * The fundraiser's ID.
   */
  fundraiserId: number | string
}

/**
 * A started donation, ready to be confirmed in the browser.
 */
export type CreatedDonation = {
  /**
   * The PaymentIntent's client secret, for Stripe's `confirmPayment`.
   */
  clientSecret: string
  /**
   * What to show once the payment succeeds: the fundraiser's message, or
   * where to send the contact.
   */
  confirmation: {
    message?: unknown
    redirect?: string
    type: 'message' | 'redirect'
  }
}

type DonationResponse = {
  data?: CreatedDonation
  error?: {
    code: string
    message: string
  }
  success: boolean
}

/**
 * Starts a donation to a fundraiser and returns the client secret to confirm
 * it with, using Stripe's Payment Element. For monthly and yearly gifts it's
 * the subscription's first invoice, confirmed the same way. Nothing is recorded until
 * Stripe confirms the payment.
 *
 * Doesn't need Stripe's packages, so a site can confirm the payment however
 * it likes.
 *
 * @throws Error with the API's message if the donation can't be started,
 * e.g. an amount the fundraiser doesn't allow
 *
 * @example
 * ```tsx
 * const { clientSecret, confirmation } = await createDonation({
 *   amount: 25,
 *   data: { email, firstName, lastName },
 *   fundraiserId: fundraiser.id,
 * })
 * const { error } = await stripe.confirmPayment({
 *   clientSecret,
 *   confirmParams: { return_url: window.location.href },
 *   elements,
 *   redirect: 'if_required',
 * })
 * ```
 */
export async function createDonation({
  amount,
  data,
  frequency,
  fundraiserId,
}: DonationArgs): Promise<CreatedDonation> {
  const response = await fetch(apiUrl, {
    body: JSON.stringify({ amount, data, frequency, fundraiserId }),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
  })

  const result: DonationResponse = await response.json()

  if (!result.success || !result.data) {
    throw new Error(result.error?.message || 'Donation failed')
  }

  return result.data
}
