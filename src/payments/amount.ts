import { hasValidPrecision } from '../helpers/currency.js'

/**
 * The fields of a fundraiser that decide which amounts are allowed.
 */
export type FundraiserAmounts = {
  allowCustomAmount?: boolean | null
  amounts?: { amount: number }[] | null
  minimumAmount?: null | number
}

/**
 * Checks a donation amount (in normal units, 25 is $25) against its
 * fundraiser. The server and `FundraiserProvider` both use it, so the form
 * catches what the server would reject.
 *
 * @returns a message fit to show the contact, or null if the amount is allowed
 */
export function donationAmountError(
  fundraiser: FundraiserAmounts,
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

  const suggested = (fundraiser.amounts ?? []).map((option) => option.amount)

  if (fundraiser.allowCustomAmount === false && !suggested.includes(amount)) {
    return 'Amount must be one of the suggested amounts'
  }

  if (amount < (fundraiser.minimumAmount ?? 0)) {
    return `Amount must be at least ${fundraiser.minimumAmount}`
  }

  return null
}
