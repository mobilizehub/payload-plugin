export const CONSTS = {
  defaultFromAddress: process.env.DEFAULT_FROM_ADDRESS,
  defaultFromName: process.env.DEFAULT_FROM_NAME,
}

/**
 * The webhook secret tests sign Stripe events with, and the dev app uses when
 * dev/.env has no Stripe key.
 */
export const STRIPE_TEST_WEBHOOK_SECRET = 'whsec_test_mobilizehub'
