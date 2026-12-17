/**
 * Converts an amount in major units ($25.50) to the currency's smallest unit
 * (2550), which is what payment providers and transactions use.
 *
 * Rounds, so floating-point error in the input (19.99 * 100) can't leave a
 * fraction of a cent.
 */
export const toMinorUnits = (amount: number, decimals: number): number =>
  Math.round(amount * 10 ** decimals)

/**
 * Converts an amount in the currency's smallest unit back to major units.
 */
export const fromMinorUnits = (amount: number, decimals: number): number => amount / 10 ** decimals

/**
 * Whether an amount in major units has no more decimal places than the
 * currency allows, so 25.505 is rejected for NZD and 25.5 for JPY.
 */
export const hasValidPrecision = (amount: number, decimals: number): boolean =>
  Math.abs(toMinorUnits(amount, decimals) - amount * 10 ** decimals) < 1e-6

/**
 * Formats an amount in major units for display, e.g. `formatAmount(25, 'NZD')`
 * gives "$25.00" in an en-NZ locale.
 */
export const formatAmount = (amount: number, currency: string, locale?: string): string =>
  new Intl.NumberFormat(locale, { currency, style: 'currency' }).format(amount)
