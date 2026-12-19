import type { PayloadHandler, PayloadRequest } from 'payload'

import z from 'zod'

import type { MobilizehubPluginConfig } from '../types/index.js'
import type { ActionDefinition } from './definitions.js'

import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import { isValidEmail } from '../utils/email.js'
import { tenantData, tenantOf, trustServerRequest } from '../utils/tenant.js'

/**
 * The fields of an action document the endpoint reads.
 */
export type ActionDocument = {
  [key: string]: unknown
  confirmationMessage?: unknown
  confirmationType?: 'message' | 'redirect'
  contactFields?: Array<{
    blockType: string
    required?: boolean
  }>
  id: number | string
  status?: 'draft' | 'published'
  url?: string
}

export type Confirmation = {
  message?: unknown
  redirect?: string
  type: 'message' | 'redirect'
}

export type CreateSubmissionHandlerOptions = {
  action: ActionDefinition
  /**
   * Builds extra submission data from the action and the parsed request body.
   */
  buildSubmissionData?: (args: {
    actionDoc: ActionDocument
    body: Record<string, unknown>
  }) => Record<string, unknown>
  /**
   * The message shown when the action has no confirmation message.
   */
  defaultConfirmationMessage: string
  /**
   * Extra request body fields, validated alongside `data` and the action ID.
   */
  extraBodySchema?: z.ZodRawShape
  /**
   * The request body key holding the action's ID, e.g. 'formId'.
   */
  idKey: string
  pluginConfig: MobilizehubPluginConfig
  /**
   * The response key holding the new submission's ID, e.g. 'submissionId'.
   */
  responseIdKey: string
}

/**
 * Checks the required contact fields are present and the email is valid.
 */
export function validateSubmissionData(
  data: Record<string, unknown>,
  contactFields: ActionDocument['contactFields'],
): { errors: string[]; valid: boolean } {
  const errors: string[] = []

  for (const field of contactFields ?? []) {
    if (field.required) {
      const value = data[field.blockType]
      if (value === undefined || value === null || value === '') {
        errors.push(`${field.blockType} is required`)
      }
    }
  }

  if (data.email && typeof data.email === 'string' && !isValidEmail(data.email)) {
    errors.push('Invalid email format')
  }

  return { errors, valid: errors.length === 0 }
}

/**
 * Builds the confirmation a contact sees: the action's redirect URL, or its
 * message.
 */
export function buildConfirmation(actionDoc: ActionDocument, defaultMessage: string): Confirmation {
  if (actionDoc.confirmationType === 'redirect' && actionDoc.url) {
    return { type: 'redirect', redirect: actionDoc.url }
  }

  return {
    type: 'message',
    message: actionDoc.confirmationMessage || defaultMessage,
  }
}

const capitalise = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1)

/**
 * Creates the public endpoint for taking an action.
 *
 * It validates the request, checks the action exists and is published, checks
 * the required contact fields, then creates the submission. The submission's
 * hooks create the contact, apply tags and send emails. The response carries
 * the confirmation to show.
 */
export const createSubmissionHandler = ({
  action,
  buildSubmissionData,
  defaultConfirmationMessage,
  extraBodySchema,
  idKey,
  pluginConfig,
  responseIdKey,
}: CreateSubmissionHandlerOptions): PayloadHandler => {
  const bodySchema = z.object({
    ...extraBodySchema,
    data: z.record(z.string(), z.unknown()),
    [idKey]: z.union([z.string(), z.number()]),
  })

  const getPublishedAction = async (
    req: PayloadRequest,
    id: number | string,
  ): Promise<ActionDocument | null> => {
    try {
      const actionDoc = (await req.payload.findByID({
        id,
        collection: action.collectionSlug,
        overrideAccess: true,
        req,
      })) as ActionDocument | null

      return actionDoc?.status === 'published' ? actionDoc : null
    } catch {
      return null
    }
  }

  return async (req) => {
    const { payload } = req

    trustServerRequest(pluginConfig, req)

    if (!req.json) {
      return errorResponse(ErrorCodes.BAD_REQUEST, 'No JSON body provided', 400)
    }

    try {
      const parseResult = bodySchema.safeParse(await req.json())

      if (!parseResult.success) {
        const firstError = parseResult.error.issues[0]?.message || 'Invalid request body'
        return errorResponse(ErrorCodes.VALIDATION_ERROR, firstError, 400)
      }

      const body = parseResult.data as { data: Record<string, unknown> } & Record<string, unknown>
      const actionDoc = await getPublishedAction(req, body[idKey] as number | string)

      if (!actionDoc) {
        return errorResponse(
          ErrorCodes.NOT_FOUND,
          `${capitalise(action.noun)} not found or not published`,
          404,
        )
      }

      const validation = validateSubmissionData(body.data, actionDoc.contactFields)

      if (!validation.valid) {
        return errorResponse(ErrorCodes.VALIDATION_ERROR, validation.errors.join(', '), 400)
      }

      const submission = await payload.create({
        collection: action.submissionsSlug,
        data: {
          ...buildSubmissionData?.({ actionDoc, body }),
          [action.relationField]: actionDoc.id,
          data: body.data,
          // The submission, and the contact it creates, belong to the action's tenant.
          ...tenantData(pluginConfig, tenantOf(pluginConfig, actionDoc)),
        },
        overrideAccess: true,
        req,
      })

      return successResponse(
        {
          confirmation: buildConfirmation(actionDoc, defaultConfirmationMessage),
          [responseIdKey]: submission.id,
        },
        201,
      )
    } catch (error) {
      payload.logger.error(error as Error, `Error processing ${action.submissionNoun}`)
      // The endpoint is public, so the details stay in the log.
      return errorResponse(
        ErrorCodes.INTERNAL_ERROR,
        `Failed to process ${action.submissionNoun}`,
        500,
      )
    }
  }
}
