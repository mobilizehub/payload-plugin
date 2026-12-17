import { describe, expect, it } from 'vitest'

import { formatAmount, fromMinorUnits, hasValidPrecision, toMinorUnits } from './currency.js'

describe('currency helpers', () => {
  it('converts to the smallest unit without floating-point error', () => {
    expect(toMinorUnits(19.99, 2)).toBe(1999)
    expect(toMinorUnits(25, 2)).toBe(2500)
    expect(toMinorUnits(500, 0)).toBe(500)
  })

  it('converts back from the smallest unit', () => {
    expect(fromMinorUnits(2550, 2)).toBe(25.5)
    expect(fromMinorUnits(500, 0)).toBe(500)
  })

  it("rejects more decimal places than the currency allows", () => {
    expect(hasValidPrecision(25.5, 2)).toBe(true)
    expect(hasValidPrecision(19.99, 2)).toBe(true)
    expect(hasValidPrecision(25.505, 2)).toBe(false)
    expect(hasValidPrecision(25.5, 0)).toBe(false)
  })

  it('formats for display', () => {
    expect(formatAmount(25, 'NZD', 'en-NZ')).toBe('$25.00')
  })
})
