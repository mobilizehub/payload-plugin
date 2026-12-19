import type { PaymentsConfig } from '../../types/index.js'
import type { CustomerDetails } from './customers.js'

import { stripeInterval } from '../frequencies.js'
import {
  contactMetadata,
  FREQUENCY_METADATA_KEY,
  FUNDRAISER_METADATA_KEY,
  tenantMetadata,
} from '../metadata.js'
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
  /**
   * The fundraiser's tenant, in a multi-tenant install.
   */
  tenantId?: number | string
} & CustomerDetails

/**
 * Starts a one-off donation as a PaymentIntent, for the site to confirm with
 * the Payment Element.
 *
 * Nothing is saved here. Everything needed to record the payment travels on
 * the PaymentIntent's metadata, and is read back when Stripe confirms the
 * payment. An abandoned PaymentIntent stays incomplete in Stripe.
 *
 * @returns the client secret the browser confirms the payment with
 */
export async function createDonationPayment(
  payments: PaymentsConfig,
  { amount, currency, customerId, data, fundraiser, tenantId }: DonationPaymentArgs,
): Promise<string> {
  const stripe = await getStripe(payments)

  const intent = await withContactCustomer(stripe, { customerId, data }, (customer) =>
    stripe.paymentIntents.create({
      amount,
      automatic_payment_methods: { enabled: true },
      currency: currency.toLowerCase(),
      customer,
      description: fundraiser.name,
      metadata: {
        [FUNDRAISER_METADATA_KEY]: String(fundraiser.id),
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
 * Starts a monthly or yearly donation as an incomplete subscription at the
 * contact's amount, against the fundraiser's Product. The payment method is
 * saved on the subscription for its renewals.
 *
 * The metadata goes on the subscription, so each invoice it produces can be
 * traced back. Nothing is saved here; an abandoned subscription expires by
 * itself in Stripe after 23 hours.
 *
 * @returns the first invoice's client secret, which the browser confirms
 * like a one-off payment
 */
export async function createDonationSubscription(
  payments: PaymentsConfig,
  {
    amount,
    currency,
    customerId,
    data,
    frequency,
    fundraiser,
    productId,
    tenantId,
  }: { frequency: 'monthly' | 'yearly'; productId: string } & DonationPaymentArgs,
): Promise<string> {
  const stripe = await getStripe(payments)

  const subscription = await withContactCustomer(stripe, { customerId, data }, (customer) =>
    stripe.subscriptions.create({
      customer,
      description: fundraiser.name,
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
        [FREQUENCY_METADATA_KEY]: frequency,
        [FUNDRAISER_METADATA_KEY]: String(fundraiser.id),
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
