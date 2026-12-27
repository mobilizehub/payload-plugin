import type { PayloadHandler, PayloadRequest } from 'payload'

import z from 'zod'

import type { ActionDocument } from '../actions/createSubmissionHandler.js'
import type { DonationAmounts } from '../payments/amount.js'
import type { MobilizehubPluginConfig, PaymentsConfig } from '../types/index.js'
import type { CollectionSlugOverrides } from '../utils/collection-slugs.js'

import { buildConfirmation, validateSubmissionData } from '../actions/createSubmissionHandler.js'
import { toMinorUnits } from '../helpers/currency.js'
import { checkDonationAmount } from '../payments/amount.js'
import { getStripe } from '../payments/stripe/client.js'
import { createOneOffPayment, createSubscription } from '../payments/stripe/payments.js'
import { donationProduct } from '../payments/stripe/products.js'
import { ErrorCodes, errorResponse, successResponse } from '../utils/api-response.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { tenantOf, trustServerRequest, withTenant } from '../utils/tenant.js'

type Donation = {
  currency?: null | string
  frequencies?: null | string[]
  name?: string
  stripeProductId?: null | string
} & ActionDocument &
  DonationAmounts

const bodySchema = z.object({
  amount: z.number().positive(),
  data: z.record(z.string(), z.unknown()),
  donationId: z.union([z.string(), z.number()]),
  frequency: z.enum(['one-off', 'monthly', 'yearly']).default('one-off'),
})

const findPublishedDonation = async (
  req: PayloadRequest,
  collection: string,
  id: number | string,
): Promise<Donation | null> => {
  try {
    const donation = (await req.payload.findByID({
      id,
      collection,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Donation | null

    return donation?.status === 'published' ? donation : null
  } catch {
    return null
  }
}

/**
 * Starts a one-off payment at `POST /api/donations.createPayment`.
 *
 * Takes `{ donationId, amount, data }`, with `amount` in normal units (25 is
 * $25). Checks the donation is published, and the contact's details and the
 * amount are allowed, then starts a PaymentIntent under the contact's Stripe
 * customer. Returns its `clientSecret`, for the site to confirm with the
 * Payment Element, and the donation's `confirmation`.
 *
 * Nothing is saved until Stripe confirms the payment.
 */
export const donationPaymentHandler = (
  pluginConfig: { payments: PaymentsConfig } & CollectionSlugOverrides &
    Pick<MobilizehubPluginConfig, 'tenants'>,
): PayloadHandler => {
  const { payments } = pluginConfig
  const { contacts, donations } = getCollectionSlugs(pluginConfig)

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

    const { amount, data, donationId, frequency } = parsed.data
    const donation = await findPublishedDonation(req, donations, donationId)

    if (!donation) {
      return errorResponse(ErrorCodes.NOT_FOUND, 'Donation not found or not published', 404)
    }

    const currency = payments.currencies.find(({ code }) => code === donation.currency)

    if (!currency) {
      return errorResponse(
        ErrorCodes.VALIDATION_ERROR,
        `Donations in ${donation.currency ?? 'this currency'} are not available`,
        400,
      )
    }

    const errors = [...validateSubmissionData(data, donation.contactFields).errors]
    const amountError = checkDonationAmount(donation, amount, currency)

    if (typeof data.email !== 'string' || !data.email) {
      errors.push('email is required')
    }

    if (amountError) {
      errors.push(amountError)
    }

    if (!(donation.frequencies ?? ['one-off']).includes(frequency)) {
      errors.push(`This donation doesn't take ${frequency} payments`)
    }

    if (errors.length) {
      return errorResponse(ErrorCodes.VALIDATION_ERROR, [...new Set(errors)].join(', '), 400)
    }

    // The payment, and the contact it creates, belong to the donation's tenant.
    const tenantId = tenantOf(pluginConfig, donation)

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

      const name = donation.name || `Donation ${donation.id}`
      const args = {
        amount: toMinorUnits(amount, currency.decimals),
        currency: currency.code,
        customerId: contact?.stripeCustomerId as string | undefined,
        data,
        donation: { id: donation.id, name },
        tenantId,
      }

      let clientSecret: string

      if (frequency === 'one-off') {
        clientSecret = await createOneOffPayment(payments, args)
      } else {
        const product = await donationProduct(await getStripe(payments), { ...donation, name })

        if (product.created) {
          await req.payload.update({
            id: donation.id,
            collection: donations,
            data: { stripeProductId: product.id },
            overrideAccess: true,
            req,
          })
        }

        clientSecret = await createSubscription(payments, {
          ...args,
          frequency,
          productId: product.id,
        })
      }

      return successResponse(
        {
          clientSecret,
          confirmation: buildConfirmation(donation, 'Thank you for your donation.'),
        },
        201,
      )
    } catch (error) {
      logger.error({ donation: donation.id, err: error }, 'Stripe payment not started')
      return errorResponse(ErrorCodes.INTERNAL_ERROR, 'Could not start the payment', 502)
    }
  }
}
