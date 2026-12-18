import type { PayloadRequest } from 'payload'
import type Stripe from 'stripe'

import type { PaymentsPluginConfig } from './config.js'

import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { recordDonationPayment } from './recordPayment.js'
import { getStripe } from './stripe/client.js'

export type RecordRefundResult =
  | { reason: string; recorded: false }
  | { recorded: true; repeat: boolean; transactionId: number | string }

type Transaction = {
  activity?: { timestamp: string; type: string }[] | null
  amountRefunded?: null | number
  id: number | string
}

/**
 * Records a refund made in the Stripe Dashboard, from `charge.refunded`.
 *
 * `amount_refunded` is the running total, so the transaction takes it as it
 * is, and is marked refunded once the whole charge has been refunded. An event
 * with no more refunded than the transaction already shows is a repeat, or
 * arrived after a later one, and changes nothing.
 *
 * Stripe doesn't promise to send events in order. If the refund arrives
 * before the payment is recorded, the payment is recorded first. Refunds of
 * payments a fundraiser didn't start are ignored.
 */
export async function recordRefund(
  pluginConfig: PaymentsPluginConfig,
  req: PayloadRequest,
  charge: Stripe.Charge,
  refundedAt: Date,
): Promise<RecordRefundResult> {
  const { payload } = req
  const slugs = getCollectionSlugs(pluginConfig)
  const paymentIntentId =
    typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id

  if (!paymentIntentId) {
    return { reason: 'no PaymentIntent', recorded: false }
  }

  const findTransaction = async () =>
    (
      await payload.find({
        collection: slugs.transactions,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
        where: { stripePaymentIntentId: { equals: paymentIntentId } },
      })
    ).docs[0] as Transaction | undefined

  let transaction = await findTransaction()

  if (!transaction) {
    const stripe = await getStripe(pluginConfig.payments)
    const payment = await recordDonationPayment(
      pluginConfig,
      req,
      await stripe.paymentIntents.retrieve(paymentIntentId),
    )

    if (!payment.recorded) {
      return payment
    }

    transaction = await findTransaction()

    if (!transaction) {
      throw new Error(`Transaction ${payment.transactionId} not found after recording it`)
    }
  }

  if (charge.amount_refunded <= (transaction.amountRefunded ?? 0)) {
    return { recorded: true, repeat: true, transactionId: transaction.id }
  }

  await payload.update({
    id: transaction.id,
    collection: slugs.transactions,
    data: {
      activity: [
        ...(transaction.activity ?? []),
        { type: 'charge.refunded', timestamp: refundedAt.toISOString() },
      ],
      amountRefunded: charge.amount_refunded,
      status: charge.refunded ? 'refunded' : 'succeeded',
    },
    overrideAccess: true,
    req,
  })

  return { recorded: true, repeat: false, transactionId: transaction.id }
}
