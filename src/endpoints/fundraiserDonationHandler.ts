import type { PayloadHandler, PayloadRequest } from 'payload'

import z from 'zod'

import type { ActionDocument } from '../actions/createSubmissionHandler.js'
import type { FundraiserAmounts } from '../payments/amount.js'
import type { MobilizehubPluginConfig, PaymentsConfig } from '../types/index.js'
import type { CollectionSlugOverrides } from '../utils/collection-slugs.js'

import { buildConfirmation, validateSubmissionData } from '../actions/createSubmissionHandler.js'
import { toMinorUnits } from '../helpers/currency.js'
import { donationAmountError } from '../payments/amount.js'
import { getStripe } from '../payments/stripe/client.js'
import { createDonationPayment, createDonationSubscription } from '../payments/stripe/donations.js'
import { fundraiserProduct } from '../payments/stripe/products.js'
import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { tenantOf, trustServerRequest, withTenant } from '../utils/tenant.js'

type Fundraiser = {
  currency?: null | string
  frequencies?: null | string[]
  name?: string
  stripeProductId?: null | string
} & ActionDocument &
  FundraiserAmounts

const bodySchema = z.object({
  amount: z.number().positive(),
  data: z.record(z.string(), z.unknown()),
  frequency: z.enum(['one-off', 'monthly', 'yearly']).default('one-off'),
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
  pluginConfig: { payments: PaymentsConfig } & CollectionSlugOverrides &
    Pick<MobilizehubPluginConfig, 'tenants'>,
): PayloadHandler => {
  const { payments } = pluginConfig
  const { contacts, fundraisers } = getCollectionSlugs(pluginConfig)

  return async (req) => {
    const { logger } = req.payload

    trustServerRequest(pluginConfig, req)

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

    const { amount, data, frequency, fundraiserId } = parsed.data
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

    if (!(fundraiser.frequencies ?? ['one-off']).includes(frequency)) {
      errors.push(`This fundraiser doesn't take ${frequency} donations`)
    }

    if (errors.length) {
      return errorResponse(ErrorCodes.VALIDATION_ERROR, [...new Set(errors)].join(', '), 400)
    }

    // The donation, and the contact it creates, belong to the fundraiser's tenant.
    const tenantId = tenantOf(pluginConfig, fundraiser)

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
        where: withTenant(pluginConfig, { email: { equals: data.email } }, tenantId),
      })

      const name = fundraiser.name || `Fundraiser ${fundraiser.id}`
      const args = {
        amount: toMinorUnits(amount, currency.decimals),
        currency: currency.code,
        customerId: contact?.stripeCustomerId as string | undefined,
        data,
        fundraiser: { id: fundraiser.id, name },
        tenantId,
      }

      let clientSecret: string

      if (frequency === 'one-off') {
        clientSecret = await createDonationPayment(payments, args)
      } else {
        const product = await fundraiserProduct(await getStripe(payments), { ...fundraiser, name })

        if (product.created) {
          await req.payload.update({
            id: fundraiser.id,
            collection: fundraisers,
            data: { stripeProductId: product.id },
            overrideAccess: true,
            req,
          })
        }

        clientSecret = await createDonationSubscription(payments, {
          ...args,
          frequency,
          productId: product.id,
        })
      }

      return successResponse(
        {
          clientSecret,
          confirmation: buildConfirmation(fundraiser, 'Thank you for your donation.'),
        },
        201,
      )
    } catch (error) {
      logger.error({ err: error, fundraiser: fundraiser.id }, 'Stripe payment not started')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Could not start the donation', 502)
    }
  }
}
