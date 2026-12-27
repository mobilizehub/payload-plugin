import type { CollectionAfterChangeHook } from 'payload'

import { ValidationError } from 'payload'

import type { PaymentsPluginConfig } from './config.js'

import { getActionDefinitions, relationID } from '../actions/definitions.js'
import { createSendAutoresponseHook } from '../actions/hooks/sendAutoresponse.js'
import { grantMembership } from '../memberships/grantMembership.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { addContactTags, tagIDs } from '../utils/contacts.js'
import { tenantOf } from '../utils/tenant.js'

/**
 * Thanks and tags a donor once their payment is recorded: the donation's
 * tags go on the contact, and its autoresponse is queued.
 *
 * A transaction is only created once Stripe confirms the payment, and this
 * runs on create, so nobody is thanked or tagged for a payment that didn't
 * happen, and a repeated Stripe event (which creates nothing) sends nothing.
 * Failures are logged, never thrown: the payment is recorded either way.
 */
export const createPaymentFollowUpHook = (
  pluginConfig: PaymentsPluginConfig,
): CollectionAfterChangeHook => {
  const slugs = getCollectionSlugs(pluginConfig)
  const queueAutoresponse = createSendAutoresponseHook(
    pluginConfig,
    getActionDefinitions(pluginConfig).donations,
  )

  return async (args) => {
    const { doc, operation, req } = args
    const donationId = relationID(doc.donation)

    // Renewals of a subscription don't thank or tag again.
    if (operation !== 'create' || !donationId || doc.initialTransaction) {
      return doc
    }

    const contactId = relationID(doc.contact)

    if (contactId) {
      try {
        const donation = await req.payload.findByID({
          id: donationId,
          collection: slugs.donations,
          depth: 0,
          overrideAccess: true,
          req,
        })

        const added = await addContactTags(req, slugs.contacts, contactId, tagIDs(donation))

        if (added.length) {
          req.payload.logger.info(`Applied ${added.length} donation tags to contact ${contactId}`)
        }
      } catch (error) {
        req.payload.logger.error(
          { err: error, transaction: doc.id },
          `Donation tags not applied to contact ${contactId}`,
        )
      }
    }

    return queueAutoresponse(args)
  }
}

/**
 * Makes a donor a member when their donation has a membership, and keeps a
 * subscription's member in step with the subscription.
 *
 * - A one-off payment, or a subscription's first payment, makes the contact a
 *   member, unless they already have the membership active. Renewals don't.
 * - When a subscription lapses, revives or is cancelled, its member's status
 *   follows. It isn't made active again if the contact has the same
 *   membership active from elsewhere.
 *
 * Errors are thrown, so the webhook fails and Stripe sends the event again.
 */
export const createPaymentMembershipHook = (
  pluginConfig: PaymentsPluginConfig,
): CollectionAfterChangeHook => {
  const slugs = getCollectionSlugs(pluginConfig)

  return async ({ doc, operation, previousDoc, req }) => {
    if (doc.initialTransaction) {
      return doc
    }

    if (operation === 'update') {
      const status = doc.subscriptionStatus

      if (!doc.stripeSubscriptionId || !status || status === previousDoc?.subscriptionStatus) {
        return doc
      }

      const {
        docs: [member],
      } = await req.payload.find({
        collection: slugs.members,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
        where: {
          and: [
            { 'submission.relationTo': { equals: slugs.transactions } },
            { 'submission.value': { equals: doc.id } },
          ],
        },
      })

      if (!member || member.status === status) {
        return doc
      }

      try {
        await req.payload.update({
          id: member.id,
          collection: slugs.members,
          data: { status },
          overrideAccess: true,
          req,
        })
      } catch (error) {
        if (!(error instanceof ValidationError)) {
          throw error
        }
        req.payload.logger.warn(
          { member: member.id, transaction: doc.id },
          'Membership not made active again: the contact already has this membership active',
        )
      }
      return doc
    }

    const contact = relationID(doc.contact)
    const donationId = relationID(doc.donation)

    if (!contact || !donationId) {
      return doc
    }

    const donation = await req.payload.findByID({
      id: donationId,
      collection: slugs.donations,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })
    const membership = relationID(donation?.membership)

    if (membership) {
      await grantMembership(pluginConfig, req, {
        contact,
        membership,
        source: doc.stripeSubscriptionId ? 'subscription' : 'action',
        startedAt: doc.createdAt,
        submission: { relationTo: slugs.transactions, value: doc.id },
        tenant: tenantOf(pluginConfig, doc),
      })
    }

    return doc
  }
}
