import { describe, expect, it } from 'vitest'

import { stripeDashboardUrl } from './dashboard.js'

describe('stripeDashboardUrl', () => {
  it.each([
    ['pi_123', 'test', 'https://dashboard.stripe.com/test/payments/pi_123'],
    ['pi_123', 'live', 'https://dashboard.stripe.com/payments/pi_123'],
    ['cus_123', 'test', 'https://dashboard.stripe.com/test/customers/cus_123'],
    ['in_123', 'live', 'https://dashboard.stripe.com/invoices/in_123'],
    ['sub_123', 'test', 'https://dashboard.stripe.com/test/subscriptions/sub_123'],
  ] as const)('links %s in %s mode', (id, mode, url) => {
    expect(stripeDashboardUrl(id, mode)).toBe(url)
  })

  it('searches for IDs without a page of their own', () => {
    expect(stripeDashboardUrl('seti_test_a1', 'test')).toBe(
      'https://dashboard.stripe.com/test/search?query=seti_test_a1',
    )
  })
})
