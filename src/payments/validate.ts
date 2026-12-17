import type { Currency, PaymentsConfig } from '../types/index.js'

import { hasValidPrecision } from '../helpers/currency.js'

/**
 * The fields of a fundraiser that decide which amounts are allowed.
 */
export type FundraiserAmounts = {
  allowCustomAmount?: boolean | null
  amounts?: { amount: number }[] | null
  currency?: null | string
  minimumAmount?: null | number
}

export const findCurrency = (
  payments: PaymentsConfig,
  code: null | string | undefined,
): Currency | undefined => payments.currencies.find((currency) => currency.code === code)

/**
 * Checks a donation against its fundraiser: the email is present, the
 * currency is still configured, and the amount (in normal units) is allowed.
 *
 * @returns the problems found; empty if the donation can go ahead
 */
export function validateDonation(
  payments: PaymentsConfig,
  fundraiser: FundraiserAmounts,
  { amount, data }: { amount: number; data: Record<string, unknown> },
): string[] {
  const errors = typeof data.email === 'string' && data.email ? [] : ['email is required']
  const currency = findCurrency(payments, fundraiser.currency)

  if (!currency) {
    return [...errors, `Donations in ${fundraiser.currency ?? 'this currency'} are not available`]
  }

  const suggested = (fundraiser.amounts ?? []).map((option) => option.amount)

  if (!(amount > 0)) {
    errors.push('Amount must be more than zero')
  } else if (!hasValidPrecision(amount, currency.decimals)) {
    errors.push(`Amount has too many decimal places for ${currency.code}`)
  } else if (fundraiser.allowCustomAmount === false && !suggested.includes(amount)) {
    errors.push('Amount must be one of the suggested amounts')
  } else if (amount < (fundraiser.minimumAmount ?? 0)) {
    errors.push(`Amount must be at least ${fundraiser.minimumAmount}`)
  }

  return errors
}
