import { mobilizehubPlugin } from 'payload-plugin'
import { resendAdapter } from 'payload-plugin/adapters'

import { CONSTS, STRIPE_TEST_WEBHOOK_SECRET } from './consts.js'
import { testEmailAdapter } from './helpers/recordingEmailAdapter.js'
import { renderEmailTemplate } from './helpers/renderEmailTemplate.js'

export const mobilizehub = mobilizehubPlugin({
  broadcastConfig: {
    batchSize: 10,
    taskSchedule: '* * * * *', // every minute
  },
  email: process.env.VITEST
    ? testEmailAdapter
    : resendAdapter({
        apiKey: process.env.RESEND_API_KEY!,
        defaultFromAddress: CONSTS.defaultFromAddress!,
        defaultFromName: CONSTS.defaultFromName!,
        render: renderEmailTemplate,
        webhookSecret: process.env.RESEND_WEBHOOK_SECRET!,
      }),
  // Payments are always on, so the generated types and import map don't
  // depend on whether dev/.env (which the Payload CLI doesn't read) has a key.
  // Tests use a fake key so they never depend on a real account.
  payments: {
    currencies: [{ code: 'NZD', decimals: 2, label: 'NZ Dollar', symbol: '$' }],
    stripe:
      process.env.VITEST || !process.env.STRIPE_SECRET_KEY
        ? { secretKey: 'sk_test_unset', webhookSecret: STRIPE_TEST_WEBHOOK_SECRET }
        : {
            secretKey: process.env.STRIPE_SECRET_KEY,
            webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
          },
  },
})
