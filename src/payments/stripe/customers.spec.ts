import type Stripe from 'stripe'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { withContactCustomer } from './customers.js'

const list = vi.fn()
const create = vi.fn()
const stripe = { customers: { create, list } } as unknown as Stripe

const data = { email: 'a@example.com', firstName: 'Ana', lastName: 'Lee' }

const missingCustomer = Object.assign(new Error('No such customer'), {
  code: 'resource_missing',
  param: 'customer',
})

describe('withContactCustomer', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue({ data: [] })
    create.mockReset().mockResolvedValue({ id: 'cus_new' })
  })

  it("uses the contact's saved customer without looking anything up", async () => {
    const start = vi.fn().mockResolvedValue('started')

    await expect(withContactCustomer(stripe, { customerId: 'cus_known', data }, start)).resolves.toBe(
      'started',
    )

    expect(start).toHaveBeenCalledWith('cus_known')
    expect(list).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('reuses a Stripe customer with the same email', async () => {
    list.mockResolvedValue({ data: [{ id: 'cus_by_email' }] })
    const start = vi.fn().mockResolvedValue('started')

    await withContactCustomer(stripe, { data }, start)

    expect(list).toHaveBeenCalledWith({ email: 'a@example.com', limit: 1 })
    expect(start).toHaveBeenCalledWith('cus_by_email')
    expect(create).not.toHaveBeenCalled()
  })

  it('creates a customer with the email and name for a new contact', async () => {
    const start = vi.fn().mockResolvedValue('started')

    await withContactCustomer(stripe, { data }, start)

    expect(create).toHaveBeenCalledWith({ name: 'Ana Lee', email: 'a@example.com' })
    expect(start).toHaveBeenCalledWith('cus_new')
  })

  it('falls back to the email when Stripe no longer knows the saved customer', async () => {
    const start = vi.fn().mockRejectedValueOnce(missingCustomer).mockResolvedValueOnce('started')

    await expect(
      withContactCustomer(stripe, { customerId: 'cus_from_other_mode', data }, start),
    ).resolves.toBe('started')

    expect(start.mock.calls).toEqual([['cus_from_other_mode'], ['cus_new']])
  })

  it('passes on any other Stripe error', async () => {
    const start = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('Rate limited'), { code: 'rate_limit' }))

    await expect(withContactCustomer(stripe, { customerId: 'cus_known', data }, start)).rejects.toThrow(
      'Rate limited',
    )
    expect(start).toHaveBeenCalledTimes(1)
    expect(list).not.toHaveBeenCalled()
  })
})
