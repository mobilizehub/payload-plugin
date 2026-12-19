import type Stripe from 'stripe'


export type CustomerDetails = {
  /**
   * The contact's saved Stripe customer, from an earlier payment.
   */
  customerId?: null | string
  /**
   * The contact's submitted details; `email` is required.
   */
  data: Record<string, unknown>
}

/**
 * Whether Stripe rejected a request because the customer it names doesn't
 * exist in this account and mode: deleted, or saved while using the other
 * mode's keys (test or live).
 */
const isMissingCustomer = (error: unknown): boolean => {
  const { code, param } = (error ?? {}) as { code?: string; param?: string }

  return code === 'resource_missing' && param === 'customer'
}

const nameFrom = (data: Record<string, unknown>): string | undefined => {
  const name = [data.firstName, data.lastName]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .join(' ')

  return name || undefined
}

/**
 * A Stripe customer for the email: the first one Stripe already has with it,
 * otherwise a new one with the contact's name.
 */
export async function customerForEmail(
  stripe: Stripe,
  data: Record<string, unknown>,
): Promise<string> {
  const email = data.email as string
  const {
    data: [existing],
  } = await stripe.customers.list({ email, limit: 1 })

  if (existing) {
    return existing.id
  }

  const customer = await stripe.customers.create({ name: nameFrom(data), email })

  return customer.id
}

/**
 * Starts a payment under the contact's Stripe customer, so all their
 * payments are filed together and the customer portal shows them.
 *
 * Uses the saved customer if there is one. If there isn't, or Stripe no
 * longer knows it (deleted, or saved while using the other mode's keys),
 * it uses a customer with the same email, or creates one. Recording the
 * payment saves the customer on the contact.
 */
export async function withContactCustomer<T>(
  stripe: Stripe,
  { customerId, data }: CustomerDetails,
  start: (customer: string) => Promise<T>,
): Promise<T> {
  if (customerId) {
    try {
      return await start(customerId)
    } catch (error) {
      if (!isMissingCustomer(error)) {
        throw error
      }
    }
  }

  return start(await customerForEmail(stripe, data))
}
