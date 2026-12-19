import type { PayloadHandler } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { createSubmissionHandler } from '../actions/createSubmissionHandler.js'
import { getActionDefinitions } from '../actions/definitions.js'

/**
 * Creates the public petition signature endpoint handler.
 *
 * Accepts `{ petitionId, data }`, validates it against the published petition,
 * creates a petition signature and returns the petition's confirmation with the
 * `signatureId`.
 */
export const petitionSignatureHandler = (pluginConfig: MobilizehubPluginConfig): PayloadHandler =>
  createSubmissionHandler({
    action: getActionDefinitions(pluginConfig).petitions,
    defaultConfirmationMessage: 'Thank you for signing this petition.',
    idKey: 'petitionId',
    pluginConfig,
    responseIdKey: 'signatureId',
  })
