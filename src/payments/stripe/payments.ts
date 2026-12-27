import type { PaymentsConfig } from '../../types/index.js'
import type { CustomerDetails } from './customers.js'

import { stripeInterval } from '../frequencies.js'
import {
  contactMetadata,
  DONATION_METADATA_KEY,
  FREQUENCY_METADATA_KEY,
  tenantMetadata,
} from '../metadata.js'
import { getStripe } from './client.js'
import { withContactCustomer } from './customers.js'

export type CreatePaymentArgs = {
  /**
   * In the currency's smallest unit, e.g. 2500 for $25.00.
   */
  amount: number
  /**
   * ISO 4217 code, e.g. 'NZD'.
   */
  currency: string
  donation: { id: number | string; name: string }
  /**
   * The donation's tenant, in a multi-tenant install.
   */
  tenantId?: number | string
} & CustomerDetails

/**
 * Starts a one-off payment as a PaymentIntent, for the site to confirm with
 * the Payment Element.
 *
 * Nothing is saved here. Everything needed to record the payment travels on
 * the PaymentIntent's metadata, and is read back when Stripe confirms the
 * payment. An abandoned PaymentIntent stays incomplete in Stripe.
 *
 * @returns the client secret the browser confirms the payment with
 */
export async function createOneOffPayment(
  payments: PaymentsConfig,
  { amount, currency, customerId, data, donation, tenantId }: CreatePaymentArgs,
): Promise<string> {
  const stripe = await getStripe(payments)

  const intent = await withContactCustomer(stripe, { customerId, data }, (customer) =>
    stripe.paymentIntents.create({
      amount,
      automatic_payment_methods: { enabled: true },
      currency: currency.toLowerCase(),
      customer,
      description: donation.name,
      metadata: {
        [DONATION_METADATA_KEY]: String(donation.id),
        ...tenantMetadata(tenantId),
        ...contactMetadata(data),
      },
    }),
  )

  if (!intent.client_secret) {
    throw new Error(`Stripe returned PaymentIntent ${intent.id} without a client secret`)
  }

  return intent.client_secret
}

/**
 * Starts a monthly or yearly subscription as an incomplete subscription at the
 * contact's amount, against the donation's Product. The payment method is
 * saved on the subscription for its renewals.
 *
 * The metadata goes on the subscription, so each invoice it produces can be
 * traced back. Nothing is saved here; an abandoned subscription expires by
 * itself in Stripe after 23 hours.
 *
 * @returns the first invoice's client secret, which the browser confirms
 * like a one-off payment
 */
export async function createSubscription(
  payments: PaymentsConfig,
  {
    amount,
    currency,
    customerId,
    data,
    donation,
    frequency,
    productId,
    tenantId,
  }: { frequency: 'monthly' | 'yearly'; productId: string } & CreatePaymentArgs,
): Promise<string> {
  const stripe = await getStripe(payments)

  const subscription = await withContactCustomer(stripe, { customerId, data }, (customer) =>
    stripe.subscriptions.create({
      customer,
      description: donation.name,
      expand: ['latest_invoice.confirmation_secret'],
      items: [
        {
          price_data: {
            currency: currency.toLowerCase(),
            product: productId,
            recurring: { interval: stripeInterval(frequency) },
            unit_amount: amount,
          },
        },
      ],
      metadata: {
        [DONATION_METADATA_KEY]: String(donation.id),
        [FREQUENCY_METADATA_KEY]: frequency,
        ...tenantMetadata(tenantId),
        ...contactMetadata(data),
      },
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
    }),
  )

  const invoice = subscription.latest_invoice
  const clientSecret = typeof invoice === 'object' ? invoice?.confirmation_secret?.client_secret : null

  if (!clientSecret) {
    throw new Error(`Stripe returned subscription ${subscription.id} without a client secret`)
  }

  return clientSecret
}
