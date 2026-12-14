import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import type { CollectionAfterChangeHook } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'
import type { ActionDefinition } from '../definitions.js'

import { getCollectionSlugs } from '../../utils/collection-slugs.js'
import { formatFromAddress } from '../../utils/email.js'
import { parseLexicalContent } from '../../utils/lexical.js'
import { relationID } from '../definitions.js'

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

/**
 * Creates the hook that emails a contact after they take an action, when the
 * action has its autoresponse enabled.
 *
 * Errors are logged, never thrown, so the submission is still saved.
 */
export const createSendAutoresponseHook = (
  pluginConfig: MobilizehubPluginConfig,
  action: ActionDefinition,
): CollectionAfterChangeHook => {
  const contactsSlug = getCollectionSlugs(pluginConfig).contacts
  const { collectionSlug, noun, relationField, submissionNoun } = action

  return async ({ doc, operation, req }) => {
    if (operation !== 'create') {
      return doc
    }

    const { payload } = req
    const logger = payload.logger

    try {
      const actionId = relationID(doc[relationField])

      if (!actionId) {
        return doc
      }

      const actionDoc = await payload.findByID({
        id: actionId,
        collection: collectionSlug,
        overrideAccess: true,
        req,
      })

      const autoresponse = actionDoc?.autoresponse as AutoresponseConfig | undefined

      if (!autoresponse?.enabled) {
        return doc
      }

      const contactId = relationID(doc.contact)

      if (!contactId) {
        logger.warn(`The ${submissionNoun} has no linked contact, skipping autoresponse`)
        return doc
      }

      const contact = await payload.findByID({
        id: contactId,
        collection: contactsSlug,
        overrideAccess: true,
        req,
      })

      const contactEmail = contact?.email as string | undefined

      if (!contactEmail) {
        logger.warn(`Contact ${contactId} has no email, skipping autoresponse`)
        return doc
      }

      const { content, fromAddress, fromName, previewText, replyTo, subject } = autoresponse

      if (!subject) {
        logger.warn(`The autoresponse for ${noun} ${actionId} has no subject, skipping`)
        return doc
      }

      if (!content) {
        logger.warn(`The autoresponse for ${noun} ${actionId} has no content, skipping`)
        return doc
      }

      if (!fromName || !fromAddress) {
        logger.warn(`The autoresponse for ${noun} ${actionId} has no from address, skipping`)
        return doc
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
    } catch (error) {
      logger.error(
        { [`${noun}sCollection`]: collectionSlug, err: error, submission: doc.id },
        `Autoresponse not sent for ${submissionNoun} ${doc.id}`,
      )
    }

    return doc
  }
}
