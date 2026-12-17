import type { StripeRedirectStatus } from './elements.js'
import type { StripeDonationResult } from './useStripeDonation.js'

import { hasValidPrecision } from '../helpers/currency.js'

/**
 * The fields of a fundraiser the provider reads. A fundraiser document from
 * the Local or REST API fits as it is.
 */
export type FundraiserDetails = {
  allowCustomAmount?: boolean | null
  amounts?: { amount: number }[] | null
  currency: string
  defaultAmount?: null | number
  id: number | string
  minimumAmount?: null | number
}

export type DonationStatus = 'failed' | 'idle' | 'processing' | 'submitting' | 'succeeded'

const decimalsFor = (currency: string): number =>
  new Intl.NumberFormat('en', { currency, style: 'currency' }).resolvedOptions()
    .maximumFractionDigits ?? 2

/**
 * The amount to start with: the fundraiser's default, otherwise its first
 * suggested amount.
 */
export const initialAmount = (fundraiser: FundraiserDetails): number | undefined =>
  fundraiser.defaultAmount ?? fundraiser.amounts?.[0]?.amount ?? undefined

/**
 * Checks an amount against the fundraiser before anything is sent, with the
 * same rules the server applies.
 *
 * @returns a message fit to show the contact, or null if the amount is allowed
 */
export function checkDonationAmount(
  fundraiser: FundraiserDetails,
  amount: number | undefined,
): null | string {
  if (amount === undefined || Number.isNaN(amount)) {
    return 'Choose an amount'
  }

  if (!(amount > 0)) {
    return 'Amount must be more than zero'
  }

  if (!hasValidPrecision(amount, decimalsFor(fundraiser.currency))) {
    return `Amount has too many decimal places for ${fundraiser.currency}`
  }

  const suggested = (fundraiser.amounts ?? []).map((option) => option.amount)

  if (fundraiser.allowCustomAmount === false && !suggested.includes(amount)) {
    return 'Amount must be one of the suggested amounts'
  }

  if (amount < (fundraiser.minimumAmount ?? 0)) {
    return `Amount must be at least ${fundraiser.minimumAmount}`
  }

  return null
}

/**
 * Where the donation stands, from the attempt on the page or, when Stripe
 * sent the contact back after leaving the page, from `redirect_status`.
 */
export function donationStatus({
  error,
  result,
  returned,
  submitting,
}: {
  error: null | string
  result: null | StripeDonationResult
  returned: StripeRedirectStatus | undefined
  submitting: boolean
}): DonationStatus {
  if (submitting) {
    return 'submitting'
  }

  if (result) {
    return result.status === 'processing' ? 'processing' : 'succeeded'
  }

  if (error) {
    return 'failed'
  }

  return returned ?? 'idle'
}
