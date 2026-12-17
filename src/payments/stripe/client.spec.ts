import { beforeEach, describe, expect, it, vi } from 'vitest'

const constructed = vi.hoisted(() => [] as { key: string; options: Record<string, unknown> }[])

vi.mock('stripe', () => {
  class FakeStripe {
    static API_VERSION = '2026-11-18.endive'

    constructor(key: string, options: Record<string, unknown>) {
      constructed.push({ key, options })
    }
  }

  return { default: FakeStripe }
})

const config = (secretKey: string) => ({ stripe: { secretKey } })

describe('Stripe client', () => {
  beforeEach(() => {
    vi.resetModules()
    constructed.length = 0
  })

  it("isn't created when the module loads or the mode is read", async () => {
    const { stripeMode } = await import('./client.js')

    stripeMode(config('sk_test_123'))

    expect(constructed).toHaveLength(0)
  })

  it('is created on first use and reused after that', async () => {
    const { getStripe } = await import('./client.js')

    const first = await getStripe(config('sk_test_123'))
    const second = await getStripe(config('sk_test_123'))

    expect(first).toBe(second)
    expect(constructed).toHaveLength(1)
    expect(constructed[0]).toMatchObject({
      key: 'sk_test_123',
      options: { apiVersion: '2026-11-18.endive' },
    })
  })

  it('creates one client per key, even when called concurrently', async () => {
    const { getStripe } = await import('./client.js')

    const [a, b] = await Promise.all([
      getStripe(config('sk_test_123')),
      getStripe(config('sk_test_123')),
    ])
    const other = await getStripe(config('sk_test_456'))

    expect(a).toBe(b)
    expect(other).not.toBe(a)
  })
})

describe('stripeMode', () => {
  it.each([
    ['sk_test_123', 'test'],
    ['rk_test_123', 'test'],
    ['sk_live_123', 'live'],
    ['rk_live_123', 'live'],
  ])('reads %s as %s', async (secretKey, mode) => {
    const { stripeMode } = await import('./client.js')

    expect(stripeMode(config(secretKey))).toBe(mode)
  })
})
