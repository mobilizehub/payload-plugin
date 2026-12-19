import type { PayloadHandler } from 'payload'

import z from 'zod'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { createSubmissionHandler } from '../actions/createSubmissionHandler.js'
import { getActionDefinitions } from '../actions/definitions.js'

/**
 * Maximum length of a contact-edited letter body, when the campaign allows editing.
 */
const DEFAULT_MAX_BODY_LENGTH = 10_000

/**
 * Strips HTML tags from a contact-edited body and caps its length.
 *
 * The body is plain text the whole way through - authored as text, edited in a
 * textarea, stored as text - so anything tag-shaped is markup the client had no
 * business sending.
 */
function sanitizeBody(body: string, maxLength: number): string {
  return body.replace(/<[^>]*>/g, '').slice(0, maxLength)
}

/**
 * Creates the public letter submission endpoint handler.
 *
 * Accepts `{ letterId, data, body? }`, validates it against the published
 * letter, and creates a letter submission, whose hooks deliver the letter to
 * the campaign's target. Returns the letter's confirmation with the
 * `submissionId`.
 *
 * The submitted body is discarded entirely when the campaign doesn't allow
 * editing, and is otherwise stripped of HTML and capped in length.
 */
export const letterSubmissionHandler = (pluginConfig: MobilizehubPluginConfig): PayloadHandler => {
  const maxBodyLength = pluginConfig.letterConfig?.maxBodyLength || DEFAULT_MAX_BODY_LENGTH

  return createSubmissionHandler({
    action: getActionDefinitions(pluginConfig).letters,
    buildSubmissionData: ({ actionDoc, body }) => {
      const campaignBody = typeof actionDoc.body === 'string' ? actionDoc.body : ''

      // Never trust client text when editing is off.
      const letterBody =
        actionDoc.editable && typeof body.body === 'string'
          ? sanitizeBody(body.body, maxBodyLength)
          : campaignBody

      return {
        body: letterBody,
        edited: letterBody !== campaignBody,
        subject: actionDoc.subject,
      }
    },
    defaultConfirmationMessage: 'Thank you for sending this letter.',
    extraBodySchema: { body: z.string().optional() },
    idKey: 'letterId',
    pluginConfig,
    responseIdKey: 'submissionId',
  })
}
