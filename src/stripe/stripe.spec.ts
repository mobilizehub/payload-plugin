import type { Stripe, StripeElements } from '@stripe/stripe-js'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  elementsAmount,
  initialAmount,
  pageWithoutReturnParams,
  payDonation,
  returnStatus,
} from './fundraiser.js'

describe('elementsAmount', () => {
  const fundraiser = { id: 1, currency: 'NZD', currencyDecimals: 2 }

  it("converts the amount to the currency's smallest unit", () => {
    expect(elementsAmount(fundraiser, 25)).toBe(2500)
    expect(elementsAmount({ ...fundraiser, currency: 'JPY', currencyDecimals: 0 }, 500)).toBe(500)
  })

  it('never passes Elements a zero amount', () => {
    expect(elementsAmount(fundraiser, 0)).toBe(1)
    expect(elementsAmount(fundraiser, undefined)).toBe(1)
  })
})

describe('returnStatus', () => {
  it("reads Stripe's outcome from the query string", () => {
    expect(returnStatus('?payment_intent=pi_1&redirect_status=succeeded')).toBe(
      'succeeded',
    )
    expect(returnStatus('?redirect_status=processing')).toBe('processing')
    expect(returnStatus('?redirect_status=failed')).toBe('failed')
  })

  it('ignores anything else', () => {
    expect(returnStatus('')).toBeUndefined()
    expect(returnStatus('?redirect_status=bogus')).toBeUndefined()
  })

  it("is left out of the page Stripe returns the contact to", () => {
    expect(
      pageWithoutReturnParams(
        'https://example.org/give?ref=x&payment_intent=pi_1&payment_intent_client_secret=s&redirect_status=failed',
      ),
    ).toBe('https://example.org/give?ref=x')
  })
})

describe('payDonation', () => {
  const started = {
    clientSecret: 'pi_1_secret_a',
    confirmation: { type: 'message' as const, message: 'Thanks' },
  }

  const fetchMock = vi.fn()
  const submit = vi.fn()
  const confirmPayment = vi.fn()

  const options = {
    elements: { submit } as unknown as StripeElements,
    returnUrl: 'https://example.org/fundraisers/give',
    stripe: { confirmPayment } as unknown as Stripe,
  }
  const donation = { amount: 25, data: { email: 'a@example.com' }, fundraiserId: 1 }

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset().mockResolvedValue({ json: () => ({ data: started, success: true }) })
    submit.mockReset().mockResolvedValue({})
    confirmPayment.mockReset().mockResolvedValue({ paymentIntent: { status: 'succeeded' } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('checks the details, starts the donation, then confirms it on the page', async () => {
    await expect(payDonation({ ...donation, ...options })).resolves.toEqual({
      donation: started,
      ok: true,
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
  })

  it("doesn't start a donation when the payment details are incomplete", async () => {
    submit.mockResolvedValue({ error: { message: 'Your card number is incomplete.' } })

    await expect(payDonation({ ...donation, ...options })).resolves.toEqual({
      message: 'Your card number is incomplete.',
      ok: false,
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('carries the donation on a decline, and retries the same PaymentIntent', async () => {
    confirmPayment.mockResolvedValueOnce({ error: { message: 'Your card was declined.' } })

    const declined = await payDonation({ ...donation, ...options })

    expect(declined).toEqual({ donation: started, message: 'Your card was declined.', ok: false })

    await payDonation({ ...donation, ...options, previous: started })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(confirmPayment.mock.calls[1]?.[0]).toMatchObject({ clientSecret: 'pi_1_secret_a' })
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
