import type { CollectionAfterChangeHook } from 'payload'

import type { PaymentsPluginConfig } from './config.js'

import { getActionDefinitions, relationID } from '../actions/definitions.js'
import { createSendAutoresponseHook } from '../actions/hooks/sendAutoresponse.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { addContactTags, tagIDs } from '../utils/contacts.js'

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
