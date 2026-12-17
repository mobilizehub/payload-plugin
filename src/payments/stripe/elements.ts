import type { PaymentsConfig } from '../../types/index.js'
import type { CustomerDetails } from './customers.js'

import { contactMetadata, FUNDRAISER_METADATA_KEY } from '../metadata.js'
import { getStripe } from './client.js'
import { withContactCustomer } from './customers.js'

export type DonationPaymentArgs = {
  /**
   * In the currency's smallest unit, e.g. 2500 for $25.00.
   */
  amount: number
  /**
   * ISO 4217 code, e.g. 'NZD'.
   */
  currency: string
  fundraiser: { id: number | string; name: string }
} & CustomerDetails

export type StartedPayment = {
  /**
   * What the browser confirms the payment with.
   */
  clientSecret: string
  /**
   * The PaymentIntent's ID.
   */
  id: string
}

/**
 * Starts a one-off donation as a PaymentIntent, for the site to confirm with
 * the Payment Element.
 *
 * Nothing is saved here. Everything needed to record the payment travels on
 * the PaymentIntent's metadata, and is read back when Stripe confirms the
 * payment. An abandoned PaymentIntent stays incomplete in Stripe.
 */
export async function createDonationPayment(
  payments: PaymentsConfig,
  { amount, currency, customerId, data, fundraiser }: DonationPaymentArgs,
): Promise<StartedPayment> {
  const stripe = await getStripe(payments)

  const intent = await withContactCustomer(stripe, { customerId, data }, (customer) =>
    stripe.paymentIntents.create({
      amount,
      automatic_payment_methods: { enabled: true },
      currency: currency.toLowerCase(),
      customer,
      description: fundraiser.name,
      metadata: { [FUNDRAISER_METADATA_KEY]: String(fundraiser.id), ...contactMetadata(data) },
    }),
  )

  if (!intent.client_secret) {
    throw new Error(`Stripe returned PaymentIntent ${intent.id} without a client secret`)
  }

  return { id: intent.id, clientSecret: intent.client_secret }
}
