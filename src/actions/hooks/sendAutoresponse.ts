import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import type { CollectionAfterChangeHook, PayloadRequest, TaskConfig } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'
import type { ActionDefinition, ActionKey } from '../definitions.js'

import { fundraisersEnabled } from '../../payments/config.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'
import { formatFromAddress } from '../../utils/email.js'
import { parseLexicalContent } from '../../utils/lexical.js'
import { getActionDefinitions, relationID } from '../definitions.js'

export const SEND_AUTORESPONSE_TASK = 'send-autoresponse'

const DEFAULT_EMAIL_QUEUE = 'send-emails'

/**
 * An action's autoresponse settings.
 */
type AutoresponseConfig = {
  content?: SerializedEditorState
  enabled?: boolean
  fromAddress?: string
  fromName?: string
  previewText?: string
  replyTo?: string
  subject?: string
}

type SendAutoresponseInput = {
  action: ActionKey
  submissionId: number | string
}

/**
 * Sends the autoresponse for one submission, if the action has one enabled.
 *
 * Returns without sending when there's nothing to send: autoresponse off, no
 * linked contact, or missing subject, content or sender. Throws if sending
 * fails, so the job is retried.
 */
async function sendAutoresponse(
  req: PayloadRequest,
  pluginConfig: MobilizehubPluginConfig,
  action: ActionDefinition,
  submissionId: number | string,
): Promise<'sent' | 'skipped'> {
  const { payload } = req
  const logger = payload.logger
  const { collectionSlug, noun, relationField, submissionNoun } = action

  const submission = await payload.findByID({
    id: submissionId,
    collection: action.submissionsSlug,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  if (!submission) {
    logger.warn(`The ${submissionNoun} ${submissionId} no longer exists, skipping autoresponse`)
    return 'skipped'
  }

  const actionId = relationID(submission[relationField as keyof typeof submission])

  if (!actionId) {
    return 'skipped'
  }

  const actionDoc = await payload.findByID({
    id: actionId,
    collection: collectionSlug,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  const autoresponse = actionDoc?.autoresponse as AutoresponseConfig | undefined

  if (!autoresponse?.enabled) {
    return 'skipped'
  }

  const contactId = relationID(submission.contact)

  if (!contactId) {
    logger.warn(
      `The ${submissionNoun} ${submissionId} has no linked contact, skipping autoresponse`,
    )
    return 'skipped'
  }

  const contact = await payload.findByID({
    id: contactId,
    collection: getCollectionSlugs(pluginConfig).contacts,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })

  const contactEmail = contact?.email as string | undefined

  if (!contactEmail) {
    logger.warn(`Contact ${contactId} has no email, skipping autoresponse`)
    return 'skipped'
  }

  const { content, fromAddress, fromName, previewText, replyTo, subject } = autoresponse

  if (!subject || !content || !fromName || !fromAddress) {
    logger.warn(
      `The autoresponse for ${noun} ${actionId} is missing its subject, content or sender, skipping`,
    )
    return 'skipped'
  }

  const { render, sendEmail } = pluginConfig.email(req)

  const parsedContent = parseLexicalContent(content, payload.config)
  const formattedFromAddress = formatFromAddress(fromName, fromAddress)

  const html = await render({
    from: formattedFromAddress,
    html: parsedContent.html,
    markdown: parsedContent.markdown,
    plainText: parsedContent.plainText,
    previewText,
    replyTo,
    subject,
    to: contactEmail,
    token: '', // Autoresponses have no unsubscribe token
  })

  await sendEmail({
    from: formattedFromAddress,
    html,
    replyTo: replyTo || undefined,
    subject,
    to: contactEmail,
  })

  logger.info(`Sent autoresponse to ${contactEmail} for ${noun} ${actionId}`)

  return 'sent'
}

/**
 * Creates the hook that queues a new submission's autoresponse as a job, so
 * sending doesn't slow the request and a failed send is retried.
 *
 * The job joins the request's transaction, so it's only queued if the
 * submission is saved. Errors are logged, never thrown, so the submission is
 * still saved.
 */
export const createSendAutoresponseHook = (
  pluginConfig: MobilizehubPluginConfig,
  { key, submissionNoun }: ActionDefinition,
): CollectionAfterChangeHook => {
  const queue = pluginConfig.broadcastConfig?.emailQueueName || DEFAULT_EMAIL_QUEUE

  return async ({ doc, operation, req }) => {
    if (operation !== 'create') {
      return doc
    }

    try {
      await req.payload.jobs.queue({
        input: { action: key, submissionId: doc.id },
        overrideAccess: true,
        queue,
        req,
        task: SEND_AUTORESPONSE_TASK as never,
      })
    } catch (error) {
      req.payload.logger.error(
        { err: error, submission: doc.id },
        `Autoresponse not queued for ${submissionNoun} ${doc.id}`,
      )
    }

    return doc
  }
}

/**
 * Creates the send-autoresponse task, which sends one submission's
 * autoresponse. Queued by the submission collections' afterChange hook.
 */
export const createSendAutoresponseTask = (pluginConfig: MobilizehubPluginConfig): TaskConfig => {
  const actions = getActionDefinitions(pluginConfig)
  // Only the actions that are turned on, so jobs can't name a missing collection.
  const enabledActions: ActionKey[] = [
    'forms',
    ...(pluginConfig.petitions !== false ? (['petitions'] as const) : []),
    ...(pluginConfig.letters !== false ? (['letters'] as const) : []),
    ...(fundraisersEnabled(pluginConfig) ? (['fundraisers'] as const) : []),
  ]

  return {
    slug: SEND_AUTORESPONSE_TASK,
    handler: async ({ input, req }) => {
      const { action, submissionId } = input as SendAutoresponseInput
      const definition = enabledActions.includes(action) ? actions[action] : undefined

      if (!definition) {
        throw new Error(`Unknown action "${String(action)}" for autoresponse`)
      }

      const result = await sendAutoresponse(req, pluginConfig, definition, submissionId)

      return { output: { sent: result === 'sent' } }
    },
    inputSchema: [
      {
        name: 'action',
        type: 'select',
        options: enabledActions,
        required: true,
      },
      // json rather than number or text, so numeric and UUID IDs both work
      { name: 'submissionId', type: 'json', required: true },
    ],
    outputSchema: [{ name: 'sent', type: 'checkbox' }],
    retries: 3,
  }
}
