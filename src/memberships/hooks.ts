import type { CollectionAfterChangeHook } from 'payload'

import type { ActionDefinition } from '../actions/definitions.js'
import type { MobilizehubPluginConfig } from '../types/index.js'

import { relationID } from '../actions/definitions.js'
import { tenantOf } from '../utils/tenant.js'
import { grantMembership } from './grantMembership.js'

/**
 * Makes the contact who took an action a member, when the action has a
 * membership. Runs once the submission is saved with its contact.
 *
 * Failures are logged, never thrown, so the submission is still saved.
 */
export const createSubmissionMembershipHook = (
  pluginConfig: MobilizehubPluginConfig,
  action: ActionDefinition,
): CollectionAfterChangeHook => {
  return async ({ doc, operation, req }) => {
    const contact = relationID(doc.contact)
    const actionId = relationID(doc[action.relationField])

    if (operation !== 'create' || !contact || !actionId) {
      return doc
    }

    try {
      const actionDoc = await req.payload.findByID({
        id: actionId,
        collection: action.collectionSlug,
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
        req,
      })
      const membership = relationID(actionDoc?.membership)

      if (membership) {
        await grantMembership(pluginConfig, req, {
          contact,
          membership,
          source: 'action',
          startedAt: doc.createdAt,
          submission: { relationTo: action.submissionsSlug, value: doc.id },
          tenant: tenantOf(pluginConfig, doc),
        })
      }
    } catch (error) {
      req.payload.logger.error(
        { err: error, submission: doc.id },
        `Membership not added for ${action.submissionNoun} ${doc.id}`,
      )
    }

    return doc
  }
}
