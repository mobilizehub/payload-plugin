import type Stripe from 'stripe'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fundraiserProduct } from './products.js'

const retrieve = vi.fn()
const create = vi.fn()
const stripe = { products: { create, retrieve } } as unknown as Stripe

const fundraiser = { id: 7, name: 'Fund the campaign' }

describe('fundraiserProduct', () => {
  beforeEach(() => {
    retrieve.mockReset().mockResolvedValue({ id: 'prod_saved', active: true })
    create.mockReset().mockResolvedValue({ id: 'prod_new' })
  })

  it('creates one named after the page the first time', async () => {
    await expect(fundraiserProduct(stripe, fundraiser)).resolves.toEqual({
      id: 'prod_new',
      created: true,
    })
    expect(create).toHaveBeenCalledWith({
      name: 'Fund the campaign',
      metadata: { mobilizehub_fundraiser: '7' },
    })
  })

  it('reuses the saved one while it is active', async () => {
    await expect(
      fundraiserProduct(stripe, { ...fundraiser, stripeProductId: 'prod_saved' }),
    ).resolves.toEqual({ id: 'prod_saved', created: false })
    expect(create).not.toHaveBeenCalled()
  })

  it('replaces one that was archived or deleted in Stripe', async () => {
    retrieve.mockResolvedValueOnce({ id: 'prod_saved', active: false })
    await expect(
      fundraiserProduct(stripe, { ...fundraiser, stripeProductId: 'prod_saved' }),
    ).resolves.toEqual({ id: 'prod_new', created: true })

    retrieve.mockRejectedValueOnce(Object.assign(new Error('No such product'), { code: 'resource_missing' }))
    await expect(
      fundraiserProduct(stripe, { ...fundraiser, stripeProductId: 'prod_gone' }),
    ).resolves.toEqual({ id: 'prod_new', created: true })
  })
})
