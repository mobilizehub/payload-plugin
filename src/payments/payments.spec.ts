import { describe, expect, it } from 'vitest'

import { contactFromMetadata, contactMetadata } from './metadata.js'
import { validateDonation } from './validate.js'

const payments = {
  currencies: [
    { code: 'NZD', decimals: 2, label: 'NZ Dollar', symbol: '$' },
    { code: 'JPY', decimals: 0, label: 'Yen', symbol: '¥' },
  ],
  stripe: { secretKey: 'sk_test_123' },
}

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

describe('validateDonation', () => {
  const page = {
    allowCustomAmount: true,
    amounts: [{ amount: 10 }, { amount: 25 }],
    currency: 'NZD',
    minimumAmount: 5,
  }
  const data = { email: 'a@example.com' }

  it('allows a suggested or custom amount at or above the minimum', () => {
    expect(validateDonation(payments, page, { amount: 25, data })).toEqual([])
    expect(validateDonation(payments, page, { amount: 7.5, data })).toEqual([])
  })

  it('rejects amounts the page does not allow', () => {
    expect(validateDonation(payments, page, { amount: 2, data })).toEqual([
      'Amount must be at least 5',
    ])
    expect(validateDonation(payments, page, { amount: 7.505, data })[0]).toMatch(/decimal places/)
    expect(
      validateDonation(payments, { ...page, allowCustomAmount: false }, { amount: 30, data }),
    ).toEqual(['Amount must be one of the suggested amounts'])
    expect(
      validateDonation(payments, { ...page, currency: 'JPY' }, { amount: 10.5, data })[0],
    ).toMatch(/decimal places for JPY/)
  })

  it('needs an email and a configured currency', () => {
    expect(validateDonation(payments, page, { amount: 25, data: {} })).toEqual([
      'email is required',
    ])
    expect(validateDonation(payments, { ...page, currency: 'EUR' }, { amount: 25, data })).toEqual(
      ['Donations in EUR are not available'],
    )
  })
})

