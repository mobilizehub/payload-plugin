import type { PayloadRequest } from 'payload'
import type Stripe from 'stripe'

import type { PaymentsPluginConfig } from './config.js'

import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { upsertContact } from '../utils/contacts.js'
import { contactFromMetadata, FUNDRAISER_METADATA_KEY } from './metadata.js'

export type RecordPaymentResult =
  | { reason: string; recorded: false }
  | { recorded: true; repeat: boolean; transactionId: number | string }

const idOf = (value: { id: string } | null | string | undefined): string | undefined =>
  typeof value === 'string' ? value : (value?.id ?? undefined)

/**
 * Records a one-off donation once Stripe confirms its payment.
 *
 * The PaymentIntent's metadata, written when the donation started, says
 * which fundraiser it was for and who the contact is. The contact is created or
 * updated by email, exactly as a form submission does, and given the Stripe
 * customer; then a succeeded transaction is created.
 *
 * Stripe can send the same event more than once. `stripePaymentIntentId` is
 * unique, so a repeat finds the transaction already recorded and changes
 * nothing. PaymentIntents without fundraiser metadata weren't started by a
 * fundraiser (or belong to a subscription) and are ignored.
 */
export async function recordDonationPayment(
  pluginConfig: PaymentsPluginConfig,
  req: PayloadRequest,
  paymentIntent: Stripe.PaymentIntent,
): Promise<RecordPaymentResult> {
  const { payload } = req
  const slugs = getCollectionSlugs(pluginConfig)
  const fundraiserId = paymentIntent.metadata?.[FUNDRAISER_METADATA_KEY]

  if (!fundraiserId) {
    return { reason: 'not a donation', recorded: false }
  }

  const findRecorded = async () =>
    (
      await payload.find({
        collection: slugs.transactions,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
        where: { stripePaymentIntentId: { equals: paymentIntent.id } },
      })
    ).docs[0]

  const recorded = await findRecorded()

  if (recorded) {
    return { recorded: true, repeat: true, transactionId: recorded.id }
  }

  const data = contactFromMetadata(paymentIntent.metadata)
  const customerId = idOf(paymentIntent.customer)
  let contactId: number | string | undefined

  if (typeof data.email === 'string' && data.email) {
    contactId = (await upsertContact(req, slugs.contacts, { ...data, email: data.email })).id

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
    payload.logger.warn(
      { paymentIntent: paymentIntent.id },
      'Donation has no contact email; recording it without a contact',
    )
  }

  // The fundraiser may have been deleted since; the payment is still recorded.
  const fundraiser = await payload
    .findByID({
      id: fundraiserId,
      collection: slugs.fundraisers,
      depth: 0,
      overrideAccess: true,
      req,
    })
    .catch(() => null)

  try {
    const transaction = await payload.create({
      collection: slugs.transactions,
      data: {
        activity: [
          {
            type: 'payment_intent.succeeded',
            timestamp: new Date(paymentIntent.created * 1000).toISOString(),
          },
        ],
        amount: paymentIntent.amount_received,
        contact: contactId,
        currency: paymentIntent.currency.toUpperCase(),
        data,
        frequency: 'one-off',
        fundraiser: fundraiser?.id,
        source: 'stripe',
        status: 'succeeded',
        stripePaymentIntentId: paymentIntent.id,
      },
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
