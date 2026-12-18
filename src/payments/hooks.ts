import type { CollectionAfterChangeHook } from 'payload'

import type { PaymentsPluginConfig } from './config.js'

import { getActionDefinitions, relationID } from '../actions/definitions.js'
import { createSendAutoresponseHook } from '../actions/hooks/sendAutoresponse.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { addContactTags, tagIDs } from '../utils/contacts.js'

/**
 * Thanks and tags a donor once their payment is recorded: the fundraiser's
 * tags go on the contact, and its autoresponse is queued.
 *
 * A transaction is only created once Stripe confirms the payment, and this
 * runs on create, so nobody is thanked or tagged for a payment that didn't
 * happen, and a repeated Stripe event (which creates nothing) sends nothing.
 * Failures are logged, never thrown: the payment is recorded either way.
 */
export const createDonationFollowUpHook = (
  pluginConfig: PaymentsPluginConfig,
): CollectionAfterChangeHook => {
  const slugs = getCollectionSlugs(pluginConfig)
  const queueAutoresponse = createSendAutoresponseHook(
    pluginConfig,
    getActionDefinitions(pluginConfig).fundraisers,
  )

  return async (args) => {
    const { doc, operation, req } = args
    const fundraiserId = relationID(doc.fundraiser)

    // Renewals of a recurring donation don't thank or tag again.
    if (operation !== 'create' || !fundraiserId || doc.initialTransaction) {
      return doc
    }

    const contactId = relationID(doc.contact)

    if (contactId) {
      try {
        const fundraiser = await req.payload.findByID({
          id: fundraiserId,
          collection: slugs.fundraisers,
          depth: 0,
          overrideAccess: true,
          req,
        })

        const added = await addContactTags(req, slugs.contacts, contactId, tagIDs(fundraiser))

        if (added.length) {
          req.payload.logger.info(`Applied ${added.length} fundraiser tags to contact ${contactId}`)
        }
      } catch (error) {
        req.payload.logger.error(
          { err: error, transaction: doc.id },
          `Fundraiser tags not applied to contact ${contactId}`,
        )
      }
    }

    return queueAutoresponse(args)
  }
}
