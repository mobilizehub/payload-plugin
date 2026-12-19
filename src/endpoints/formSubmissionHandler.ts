import type { PayloadHandler } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { createSubmissionHandler } from '../actions/createSubmissionHandler.js'
import { getActionDefinitions } from '../actions/definitions.js'

/**
 * Creates the public form submission endpoint handler.
 *
 * Accepts `{ formId, data }`, validates it against the published form, creates
 * a form submission and returns the form's confirmation with the `submissionId`.
 */
export const formSubmissionHandler = (pluginConfig: MobilizehubPluginConfig): PayloadHandler =>
  createSubmissionHandler({
    action: getActionDefinitions(pluginConfig).forms,
    defaultConfirmationMessage: 'Thank you for your submission.',
    idKey: 'formId',
    pluginConfig,
    responseIdKey: 'submissionId',
  })
