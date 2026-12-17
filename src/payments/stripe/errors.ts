/**
 * Whether Stripe rejected a request because the customer it names doesn't
 * exist in this account and mode: deleted, or saved while using the other
 * mode's keys (test or live).
 */
export const isMissingCustomer = (error: unknown): boolean => {
  const { code, param } = (error ?? {}) as { code?: string; param?: string }

  return code === 'resource_missing' && param === 'customer'
}
