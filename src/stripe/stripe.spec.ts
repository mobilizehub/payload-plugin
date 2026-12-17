import type { Stripe, StripeElements } from '@stripe/stripe-js'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getDonationElementsOptions, getStripeRedirectStatus } from './elements.js'
import { checkDonationAmount, donationStatus, initialAmount } from './fundraiser.js'
import { confirmStripeDonation, DonationPaymentError } from './useStripeDonation.js'

describe('getDonationElementsOptions', () => {
  it("converts the amount to the currency's smallest unit", () => {
    expect(getDonationElementsOptions({ amount: 25, currency: 'NZD' })).toEqual({
      amount: 2500,
      currency: 'nzd',
      mode: 'payment',
    })
    expect(getDonationElementsOptions({ amount: 500, currency: 'JPY' }).amount).toBe(500)
  })

  it('never passes Elements a zero amount', () => {
    expect(getDonationElementsOptions({ amount: 0, currency: 'NZD' }).amount).toBe(1)
  })
})

describe('getStripeRedirectStatus', () => {
  it("reads Stripe's outcome from a query string or search params", () => {
    expect(getStripeRedirectStatus('?payment_intent=pi_1&redirect_status=succeeded')).toBe(
      'succeeded',
    )
    expect(getStripeRedirectStatus({ redirect_status: 'failed' })).toBe('failed')
    expect(getStripeRedirectStatus(new URLSearchParams('redirect_status=processing'))).toBe(
      'processing',
    )
  })

  it('ignores anything else', () => {
    expect(getStripeRedirectStatus('')).toBeUndefined()
    expect(getStripeRedirectStatus('?redirect_status=bogus')).toBeUndefined()
  })
})

describe('confirmStripeDonation', () => {
  const started = {
    clientSecret: 'pi_1_secret_a',
    confirmation: { type: 'message' as const, message: 'Thanks' },
  }

  const fetchMock = vi.fn()
  const submit = vi.fn()
  const confirmPayment = vi.fn()
  const navigate = vi.fn()

  const options = {
    elements: { submit } as unknown as StripeElements,
    navigate,
    returnUrl: 'https://example.org/fundraisers/give',
    stripe: { confirmPayment } as unknown as Stripe,
  }
  const donation = { amount: 25, data: { email: 'a@example.com' }, fundraiserId: 1 }

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset().mockResolvedValue({ json: () => ({ data: started, success: true }) })
    submit.mockReset().mockResolvedValue({})
    confirmPayment.mockReset().mockResolvedValue({ paymentIntent: { status: 'succeeded' } })
    navigate.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('checks the details, starts the donation, then confirms it on the page', async () => {
    await expect(confirmStripeDonation({ ...donation, ...options })).resolves.toEqual({
      confirmation: started.confirmation,
      status: 'succeeded',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/fundraisers.createDonation',
      expect.objectContaining({ body: JSON.stringify(donation), method: 'POST' }),
    )
    expect(confirmPayment).toHaveBeenCalledWith({
      clientSecret: 'pi_1_secret_a',
      confirmParams: { return_url: 'https://example.org/fundraisers/give' },
      elements: options.elements,
      redirect: 'if_required',
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it("doesn't start a donation when the payment details are incomplete", async () => {
    submit.mockResolvedValue({ error: { message: 'Your card number is incomplete.' } })

    await expect(confirmStripeDonation({ ...donation, ...options })).rejects.toThrow(
      'Your card number is incomplete.',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('carries the donation on a decline, and retries the same PaymentIntent', async () => {
    confirmPayment.mockResolvedValueOnce({ error: { message: 'Your card was declined.' } })

    const declined = await confirmStripeDonation({ ...donation, ...options }).catch(
      (error: unknown) => error,
    )

    expect(declined).toBeInstanceOf(DonationPaymentError)
    expect((declined as DonationPaymentError).message).toBe('Your card was declined.')

    await confirmStripeDonation({
      ...donation,
      ...options,
      previous: (declined as DonationPaymentError).donation,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(confirmPayment.mock.calls[1]?.[0]).toMatchObject({ clientSecret: 'pi_1_secret_a' })
  })

  it("goes to the fundraiser's redirect URL once paid", async () => {
    fetchMock.mockResolvedValue({
      json: () => ({
        data: { ...started, confirmation: { type: 'redirect', redirect: '/thank-you' } },
        success: true,
      }),
    })

    await confirmStripeDonation({ ...donation, ...options })

    expect(navigate).toHaveBeenCalledWith('/thank-you')
  })
})

describe('checkDonationAmount', () => {
  const fundraiser = {
    id: 1,
    allowCustomAmount: true,
    amounts: [{ amount: 10 }, { amount: 25 }],
    currency: 'NZD',
    minimumAmount: 5,
  }

  it('allows suggested and custom amounts at or above the minimum', () => {
    expect(checkDonationAmount(fundraiser, 25)).toBeNull()
    expect(checkDonationAmount(fundraiser, 7.5)).toBeNull()
  })

  it('explains what is wrong with any other amount', () => {
    expect(checkDonationAmount(fundraiser, undefined)).toBe('Choose an amount')
    expect(checkDonationAmount(fundraiser, 0)).toBe('Amount must be more than zero')
    expect(checkDonationAmount(fundraiser, 2)).toBe('Amount must be at least 5')
    expect(checkDonationAmount(fundraiser, 7.505)).toMatch(/decimal places for NZD/)
    expect(checkDonationAmount({ ...fundraiser, currency: 'JPY' }, 10.5)).toMatch(/JPY/)
    expect(checkDonationAmount({ ...fundraiser, allowCustomAmount: false }, 30)).toBe(
      'Amount must be one of the suggested amounts',
    )
  })
})

describe('initialAmount', () => {
  it("starts at the default, or else the first suggested amount", () => {
    const fundraiser = { id: 1, amounts: [{ amount: 10 }, { amount: 25 }], currency: 'NZD' }

    expect(initialAmount({ ...fundraiser, defaultAmount: 25 })).toBe(25)
    expect(initialAmount(fundraiser)).toBe(10)
    expect(initialAmount({ ...fundraiser, amounts: [] })).toBeUndefined()
  })
})

describe('donationStatus', () => {
  const none = { error: null, result: null, returned: undefined, submitting: false }
  const paid = { confirmation: { type: 'message' as const }, status: 'succeeded' as const }

  it('follows the attempt on the page', () => {
    expect(donationStatus(none)).toBe('idle')
    expect(donationStatus({ ...none, submitting: true })).toBe('submitting')
    expect(donationStatus({ ...none, error: 'Your card was declined.' })).toBe('failed')
    expect(donationStatus({ ...none, result: paid })).toBe('succeeded')
    expect(donationStatus({ ...none, result: { ...paid, status: 'processing' } })).toBe(
      'processing',
    )
  })

  it('falls back to the outcome Stripe returned the contact with', () => {
    expect(donationStatus({ ...none, returned: 'succeeded' })).toBe('succeeded')
    expect(donationStatus({ ...none, returned: 'processing' })).toBe('processing')
    expect(donationStatus({ ...none, returned: 'failed' })).toBe('failed')
    expect(donationStatus({ ...none, returned: 'succeeded', submitting: true })).toBe('submitting')
  })
})
