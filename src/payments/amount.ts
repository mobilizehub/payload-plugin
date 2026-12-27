import { hasValidPrecision } from '../helpers/currency.js'

/**
 * The fields of a donation that decide which amounts are allowed.
 */
export type DonationAmounts = {
  allowCustomAmount?: boolean | null
  amounts?: { amount: number }[] | null
  minimumAmount?: null | number
}

/**
 * Checks a payment amount (in normal units, 25 is $25) against its
 * donation. The server and `DonationProvider` both use it, so the form
 * catches what the server would reject.
 *
 * @returns a message fit to show the contact, or null if the amount is allowed
 */
export function checkDonationAmount(
  donation: DonationAmounts,
  amount: number | undefined,
  currency: { code: string; decimals: number },
): null | string {
  if (amount === undefined || Number.isNaN(amount)) {
    return 'Choose an amount'
  }

  if (!(amount > 0)) {
    return 'Amount must be more than zero'
  }

  if (!hasValidPrecision(amount, currency.decimals)) {
    return `Amount has too many decimal places for ${currency.code}`
  }

  const suggested = (donation.amounts ?? []).map((option) => option.amount)

  if (donation.allowCustomAmount === false && !suggested.includes(amount)) {
    return 'Amount must be one of the suggested amounts'
  }

  if (amount < (donation.minimumAmount ?? 0)) {
    return `Amount must be at least ${donation.minimumAmount}`
  }

  return null
}
