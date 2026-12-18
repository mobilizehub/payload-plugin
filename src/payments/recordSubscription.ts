import type { PayloadRequest } from 'payload'
import type Stripe from 'stripe'

import type { PaymentsPluginConfig } from './config.js'

import { getCollectionSlugs } from '../utils/collection-slugs.js'

export type SubscriptionStatus = 'active' | 'cancelled' | 'lapsed'

export type RecordSubscriptionResult =
  | { reason: string; recorded: false }
  | { recorded: true; status: SubscriptionStatus; transactionId: number | string }

type FirstTransaction = {
  activity?: { timestamp: string; type: string }[] | null
  id: number | string
  subscriptionStatus?: null | SubscriptionStatus
}

/**
 * What a subscription event means for a recurring donation, or undefined if
 * it doesn't change it.
 *
 * - Deleted: it ended. Stripe's reason `payment_failed` means it lapsed;
 *   anything else (the portal, or staff in Stripe) means it was cancelled.
 * - Updated to `unpaid`: Stripe stopped retrying a failed payment, so it
 *   lapsed. Updated to `active` revives a lapsed one.
 */
export function subscriptionStatusFor(
  type: 'customer.subscription.deleted' | 'customer.subscription.updated',
  subscription: Stripe.Subscription,
): SubscriptionStatus | undefined {
  if (type === 'customer.subscription.deleted') {
    return subscription.cancellation_details?.reason === 'payment_failed' ? 'lapsed' : 'cancelled'
  }

  if (subscription.status === 'unpaid') {
    return 'lapsed'
  }

  return subscription.status === 'active' ? 'active' : undefined
}

/**
 * Follows a recurring donation's subscription when payments fail or the
 * donor stops giving, on the first transaction's `subscriptionStatus`.
 *
 * Stripe doesn't promise to send events in order, so an event older than the
 * last subscription event recorded is ignored. A cancelled donation stays
 * cancelled: Stripe can't restart a cancelled subscription. Subscriptions no
 * transaction knows about are ignored.
 */
export async function recordSubscriptionChange(
  pluginConfig: PaymentsPluginConfig,
  req: PayloadRequest,
  type: 'customer.subscription.deleted' | 'customer.subscription.updated',
  subscription: Stripe.Subscription,
  changedAt: Date,
): Promise<RecordSubscriptionResult> {
  const { payload } = req
  const { transactions } = getCollectionSlugs(pluginConfig)
  const status = subscriptionStatusFor(type, subscription)

  if (!status) {
    return { reason: `nothing to record for ${subscription.status}`, recorded: false }
  }

  const {
    docs: [first],
  } = (await payload.find({
    collection: transactions,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    req,
    where: { stripeSubscriptionId: { equals: subscription.id } },
  })) as { docs: FirstTransaction[] }

  if (!first) {
    return { reason: 'no transaction for this subscription', recorded: false }
  }

  const lastChange = Math.max(
    0,
    ...(first.activity ?? [])
      .filter((entry) => entry.type.startsWith('customer.subscription.'))
      .map((entry) => new Date(entry.timestamp).getTime()),
  )

  if (changedAt.getTime() < lastChange) {
    return { reason: 'an older event than the last one recorded', recorded: false }
  }

  if (first.subscriptionStatus === status || first.subscriptionStatus === 'cancelled') {
    return { reason: `already ${first.subscriptionStatus}`, recorded: false }
  }

  await payload.update({
    id: first.id,
    collection: transactions,
    data: {
      activity: [...(first.activity ?? []), { type, timestamp: changedAt.toISOString() }],
      subscriptionStatus: status,
    },
    overrideAccess: true,
    req,
  })

  return { recorded: true, status, transactionId: first.id }
}
