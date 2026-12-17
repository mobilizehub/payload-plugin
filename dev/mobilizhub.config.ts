import { mobilizehubPlugin } from 'payload-plugin'
import { resendAdapter } from 'payload-plugin/adapters'

import { CONSTS } from './consts.js'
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
  // Payments are on only when a Stripe key is set in dev/.env.
  ...(process.env.STRIPE_SECRET_KEY && {
    payments: {
      currencies: [{ code: 'NZD', decimals: 2, label: 'NZ Dollar', symbol: '$' }],
      stripe: {
        secretKey: process.env.STRIPE_SECRET_KEY,
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
      },
    },
  }),
})
