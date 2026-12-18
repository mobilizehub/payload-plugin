import type { PayloadHandler, PayloadRequest } from 'payload'

import z from 'zod'

import type { ActionDocument } from '../actions/createSubmissionHandler.js'
import type { FundraiserAmounts } from '../payments/amount.js'
import type { PaymentsConfig } from '../types/index.js'
import type { CollectionSlugOverrides } from '../utils/collection-slugs.js'

import { buildConfirmation, validateSubmissionData } from '../actions/createSubmissionHandler.js'
import { toMinorUnits } from '../helpers/currency.js'
import { donationAmountError } from '../payments/amount.js'
import { createDonationPayment } from '../payments/stripe/paymentIntents.js'
import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'

type Fundraiser = { currency?: null | string; name?: string } & ActionDocument & FundraiserAmounts

const bodySchema = z.object({
  amount: z.number().positive(),
  data: z.record(z.string(), z.unknown()),
  fundraiserId: z.union([z.string(), z.number()]),
})

const findPublishedFundraiser = async (
  req: PayloadRequest,
  collection: string,
  id: number | string,
): Promise<Fundraiser | null> => {
  try {
    const fundraiser = (await req.payload.findByID({
      id,
      collection,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Fundraiser | null

    return fundraiser?.status === 'published' ? fundraiser : null
  } catch {
    return null
  }
}

/**
 * Starts a one-off donation at `POST /api/fundraisers.createDonation`.
 *
 * Takes `{ fundraiserId, amount, data }`, with `amount` in normal units (25 is
 * $25). Checks the fundraiser is published, and the contact's details and the
 * amount are allowed, then starts a PaymentIntent under the contact's Stripe
 * customer. Returns its `clientSecret`, for the site to confirm with the
 * Payment Element, and the fundraiser's `confirmation`.
 *
 * Nothing is saved until Stripe confirms the payment.
 */
export const fundraiserDonationHandler = (
  pluginConfig: { payments: PaymentsConfig } & CollectionSlugOverrides,
): PayloadHandler => {
  const { payments } = pluginConfig
  const { contacts, fundraisers } = getCollectionSlugs(pluginConfig)

  return async (req) => {
    const { logger } = req.payload

    if (!req.json) {
      return errorResponse(ErrorCodes.BAD_REQUEST, 'No JSON body provided', 400)
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => undefined))

    if (!parsed.success) {
      return errorResponse(
        ErrorCodes.VALIDATION_ERROR,
        parsed.error.issues[0]?.message || 'Invalid request body',
        400,
      )
    }

    const { amount, data, fundraiserId } = parsed.data
    const fundraiser = await findPublishedFundraiser(req, fundraisers, fundraiserId)

    if (!fundraiser) {
      return errorResponse(ErrorCodes.NOT_FOUND, 'Fundraiser not found or not published', 404)
    }

    const currency = payments.currencies.find(({ code }) => code === fundraiser.currency)

    if (!currency) {
      return errorResponse(
        ErrorCodes.VALIDATION_ERROR,
        `Donations in ${fundraiser.currency ?? 'this currency'} are not available`,
        400,
      )
    }

    const errors = [...validateSubmissionData(data, fundraiser.contactFields).errors]
    const amountError = donationAmountError(fundraiser, amount, currency)

    if (typeof data.email !== 'string' || !data.email) {
      errors.push('email is required')
    }

    if (amountError) {
      errors.push(amountError)
    }

    if (errors.length) {
      return errorResponse(ErrorCodes.VALIDATION_ERROR, [...new Set(errors)].join(', '), 400)
    }

    try {
      // Read, never written here: nothing is saved until the payment succeeds.
      const {
        docs: [contact],
      } = await req.payload.find({
        collection: contacts,
        depth: 0,
        limit: 1,
        overrideAccess: true,
        req,
        select: { stripeCustomerId: true },
        where: { email: { equals: data.email } },
      })

      const clientSecret = await createDonationPayment(payments, {
        amount: toMinorUnits(amount, currency.decimals),
        currency: currency.code,
        customerId: contact?.stripeCustomerId as string | undefined,
        data,
        fundraiser: { id: fundraiser.id, name: fundraiser.name || `Fundraiser ${fundraiser.id}` },
      })

      return successResponse(
        {
          clientSecret,
          confirmation: buildConfirmation(fundraiser, 'Thank you for your donation.'),
        },
        201,
      )
    } catch (error) {
      logger.error({ err: error, fundraiser: fundraiser.id }, 'Stripe PaymentIntent not created')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Could not start the donation', 502)
    }
  }
}
