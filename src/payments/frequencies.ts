/**
 * How often a payment is given. Monthly and yearly subscriptions are Stripe
 * subscriptions.
 */
export type Frequency = 'monthly' | 'one-off' | 'yearly'

export const frequencyOptions: { label: string; value: Frequency }[] = [
  { label: 'One-off', value: 'one-off' },
  { label: 'Monthly', value: 'monthly' },
  { label: 'Yearly', value: 'yearly' },
]

export const isFrequency = (value: unknown): value is Frequency =>
  frequencyOptions.some((option) => option.value === value)

/**
 * The Stripe billing interval for a recurring frequency.
 */
export const stripeInterval = (frequency: 'monthly' | 'yearly'): 'month' | 'year' =>
  frequency === 'monthly' ? 'month' : 'year'
