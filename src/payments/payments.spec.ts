import { describe, expect, it } from 'vitest'

import { donationAmountError } from './amount.js'
import { contactFromMetadata, contactMetadata } from './metadata.js'

describe('contact metadata', () => {
  it('keeps only the standard contact fields', () => {
    expect(
      contactMetadata({
        email: 'a@example.com',
        emailOptIn: true,
        firstName: 'Ana',
        lastName: '',
        role: 'admin',
      }),
    ).toEqual({
      contact_email: 'a@example.com',
      contact_emailOptIn: 'true',
      contact_firstName: 'Ana',
    })
  })

  it("truncates values to Stripe's 500 characters", () => {
    expect(contactMetadata({ address: 'x'.repeat(600) }).contact_address).toHaveLength(500)
  })

  it('reads the details back, with opt-ins as booleans', () => {
    const data = { email: 'a@example.com', emailOptIn: false, firstName: 'Ana' }

    expect(contactFromMetadata({ ...contactMetadata(data), other: 'x' })).toEqual(data)
  })
})

describe('donationAmountError', () => {
  const fundraiser = { allowCustomAmount: true, amounts: [{ amount: 10 }, { amount: 25 }], minimumAmount: 5 }
  const nzd = { code: 'NZD', decimals: 2 }

  it('allows suggested and custom amounts at or above the minimum', () => {
    expect(donationAmountError(fundraiser, 25, nzd)).toBeNull()
    expect(donationAmountError(fundraiser, 7.5, nzd)).toBeNull()
  })

  it('explains what is wrong with any other amount', () => {
    expect(donationAmountError(fundraiser, undefined, nzd)).toBe('Choose an amount')
    expect(donationAmountError(fundraiser, 0, nzd)).toBe('Amount must be more than zero')
    expect(donationAmountError(fundraiser, 2, nzd)).toBe('Amount must be at least 5')
    expect(donationAmountError(fundraiser, 7.505, nzd)).toBe(
      'Amount has too many decimal places for NZD',
    )
    expect(donationAmountError(fundraiser, 10.5, { code: 'JPY', decimals: 0 })).toMatch(/JPY/)
    expect(donationAmountError({ ...fundraiser, allowCustomAmount: false }, 30, nzd)).toBe(
      'Amount must be one of the suggested amounts',
    )
  })
})
