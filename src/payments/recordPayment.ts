import type { PayloadRequest } from 'payload'
import type Stripe from 'stripe'

import type { PaymentsPluginConfig } from './config.js'

import { relationID } from '../actions/definitions.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { upsertContact } from '../utils/contacts.js'
import { tenantData, tenantOf } from '../utils/tenant.js'
import { isFrequency } from './frequencies.js'
import {
  contactFromMetadata,
  FREQUENCY_METADATA_KEY,
  FUNDRAISER_METADATA_KEY,
  tenantFromMetadata,
} from './metadata.js'
import { getStripe } from './stripe/client.js'

export type RecordPaymentResult =
  | { reason: string; recorded: false }
  | { recorded: true; repeat: boolean; transactionId: number | string }

type Transaction = {
  activity?: { timestamp: string; type: string }[] | null
  contact?: unknown
  data?: unknown
  fundraiser?: unknown
  id: number | string
  paidUntil?: null | string
} & Record<string, unknown>

const idOf = (value: { id: string } | null | string | undefined): string | undefined =>
  typeof value === 'string' ? value : (value?.id ?? undefined)

/**
 * Creates a transaction for a payment Stripe confirmed, unless one with the
 * same unique Stripe ID exists. Stripe can send an event more than once, and
 * at the same time; the unique field means only one is ever created.
 */
async function createOnce(
  pluginConfig: PaymentsPluginConfig,
  req: PayloadRequest,
  unique: { field: 'stripeInvoiceId' | 'stripePaymentIntentId'; value: string },
  data: () => Promise<Record<string, unknown>>,
): Promise<RecordPaymentResult> {
  const { payload } = req
  const { transactions } = getCollectionSlugs(pluginConfig)

  const findRecorded = async () =>
    (
      await payload.find({
        collection: transactions,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
        where: { [unique.field]: { equals: unique.value } },
      })
    ).docs[0]

  const recorded = await findRecorded()

  if (recorded) {
    return { recorded: true, repeat: true, transactionId: recorded.id }
  }

  try {
    const transaction = await payload.create({
      collection: transactions,
      data: { ...(await data()), [unique.field]: unique.value },
      overrideAccess: true,
      req,
    })

    return { recorded: true, repeat: false, transactionId: transaction.id }
  } catch (error) {
    // Two deliveries of the same event at once: the other one recorded it.
    const raced = await findRecorded()

    if (raced) {
      return { recorded: true, repeat: true, transactionId: raced.id }
    }

    throw error
  }
}

/**
 * The contact and fundraiser for a new donation, from the metadata written
 * when it started. The contact is created or updated by email, exactly as a
 * form submission does, and given the Stripe customer.
 */
async function donationDetails(
  pluginConfig: PaymentsPluginConfig,
  req: PayloadRequest,
  metadata: Record<string, string>,
  customerId: string | undefined,
): Promise<Record<string, unknown>> {
  const { payload } = req
  const slugs = getCollectionSlugs(pluginConfig)
  const data = contactFromMetadata(metadata)
  let contactId: number | string | undefined

  // The fundraiser may have been deleted since; the payment is still recorded.
  const fundraiser = await payload
    .findByID({
      id: metadata[FUNDRAISER_METADATA_KEY],
      collection: slugs.fundraisers,
      depth: 0,
      overrideAccess: true,
      req,
    })
    .catch(() => null)

  // The fundraiser's tenant, or the one written when the donation started if
  // the fundraiser has gone.
  const tenantId = tenantOf(pluginConfig, fundraiser) ?? tenantFromMetadata(metadata)

  if (typeof data.email === 'string' && data.email) {
    contactId = (
      await upsertContact(
        req,
        slugs.contacts,
        { ...data, email: data.email },
        { id: tenantId, config: pluginConfig },
      )
    ).id

    if (customerId) {
      await payload.update({
        id: contactId,
        collection: slugs.contacts,
        data: { stripeCustomerId: customerId },
        overrideAccess: true,
        req,
      })
    }
  } else {
    payload.logger.warn('Donation has no contact email; recording it without a contact')
  }

  return {
    contact: contactId,
    data,
    fundraiser: fundraiser?.id,
    source: 'stripe',
    status: 'succeeded',
    ...tenantData(pluginConfig, tenantId),
  }
}

/**
 * Records a one-off donation once Stripe confirms its PaymentIntent.
 *
 * PaymentIntents without fundraiser metadata weren't started by a fundraiser
 * and are ignored. So are a subscription's own PaymentIntents: its invoices
 * record those payments.
 */
export async function recordDonationPayment(
  pluginConfig: PaymentsPluginConfig,
  req: PayloadRequest,
  paymentIntent: Stripe.PaymentIntent,
): Promise<RecordPaymentResult> {
  const { metadata } = paymentIntent

  if (!metadata?.[FUNDRAISER_METADATA_KEY] || metadata[FREQUENCY_METADATA_KEY]) {
    return { reason: 'not a one-off donation', recorded: false }
  }

  return createOnce(
    pluginConfig,
    req,
    { field: 'stripePaymentIntentId', value: paymentIntent.id },
    async () => ({
      ...(await donationDetails(pluginConfig, req, metadata, idOf(paymentIntent.customer))),
      activity: [
        {
          type: 'payment_intent.succeeded',
          timestamp: new Date(paymentIntent.created * 1000).toISOString(),
        },
      ],
      amount: paymentIntent.amount_received,
      currency: paymentIntent.currency.toUpperCase(),
      frequency: 'one-off',
    }),
  )
}

/**
 * The PaymentIntent that paid an invoice, so a refund of it can find the
 * transaction.
 */
async function invoicePaymentIntent(
  pluginConfig: PaymentsPluginConfig,
  invoiceId: string,
): Promise<string | undefined> {
  const stripe = await getStripe(pluginConfig.payments)
  const { data } = await stripe.invoicePayments.list({ invoice: invoiceId, status: 'paid' })

  return data.map(({ payment }) => idOf(payment.payment_intent)).find(Boolean)
}

/**
 * Records a payment of a recurring donation once Stripe confirms its invoice.
 *
 * - The first invoice (`subscription_create`) is recorded like a one-off
 *   donation, and also holds the subscription's state: its ID, active, and
 *   the end of the period paid for.
 * - Each later invoice is a renewal: its own transaction, linked to the
 *   first, which it moves `paidUntil` forward on and makes active again.
 *
 * Stripe doesn't promise to send events in order. A renewal that arrives
 * before the first payment is recorded throws, so the webhook fails and
 * Stripe sends it again later. Invoices of subscriptions a fundraiser didn't
 * start are ignored.
 */
export async function recordInvoicePayment(
  pluginConfig: PaymentsPluginConfig,
  req: PayloadRequest,
  invoice: Stripe.Invoice,
): Promise<RecordPaymentResult> {
  const { payload } = req
  const { transactions } = getCollectionSlugs(pluginConfig)
  const subscription = invoice.parent?.subscription_details
  const metadata = subscription?.metadata
  const subscriptionId = idOf(subscription?.subscription)
  const frequency = metadata?.[FREQUENCY_METADATA_KEY]

  if (!metadata?.[FUNDRAISER_METADATA_KEY] || !subscriptionId || !isFrequency(frequency)) {
    return { reason: 'not a recurring donation', recorded: false }
  }

  const periodEnd = Math.max(0, ...invoice.lines.data.map((line) => line.period.end))
  const paidUntil = new Date(periodEnd * 1000).toISOString()
  const activity = {
    type: 'invoice.paid',
    timestamp: new Date((invoice.status_transitions.paid_at ?? invoice.created) * 1000).toISOString(),
  }
  const payment = async () => ({
    activity: [activity],
    amount: invoice.amount_paid,
    currency: invoice.currency.toUpperCase(),
    frequency,
    stripePaymentIntentId: await invoicePaymentIntent(pluginConfig, invoice.id),
  })
  const unique = { field: 'stripeInvoiceId', value: invoice.id } as const

  if (invoice.billing_reason === 'subscription_create') {
    return createOnce(pluginConfig, req, unique, async () => ({
      ...(await donationDetails(pluginConfig, req, metadata, idOf(invoice.customer))),
      ...(await payment()),
      paidUntil,
      stripeSubscriptionId: subscriptionId,
      subscriptionStatus: 'active',
    }))
  }

  const {
    docs: [first],
  } = (await payload.find({
    collection: transactions,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: { stripeSubscriptionId: { equals: subscriptionId } },
  })) as { docs: Transaction[] }

  if (!first) {
    throw new Error(`Renewal ${invoice.id} arrived before its subscription's first payment`)
  }

  const result = await createOnce(pluginConfig, req, unique, async () => ({
    ...(await payment()),
    contact: relationID(first.contact),
    data: first.data,
    fundraiser: relationID(first.fundraiser),
    initialTransaction: first.id,
    source: 'stripe',
    status: 'succeeded',
    ...tenantData(pluginConfig, tenantOf(pluginConfig, first)),
  }))

  if (result.recorded && !result.repeat) {
    const later = !first.paidUntil || new Date(paidUntil) > new Date(first.paidUntil)

    await payload.update({
      id: first.id,
      collection: transactions,
      data: {
        activity: [...(first.activity ?? []), activity],
        ...(later ? { paidUntil } : {}),
        subscriptionStatus: 'active',
      },
      overrideAccess: true,
      req,
    })
  }

  return result
}
