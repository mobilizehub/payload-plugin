import type { MobilizehubPluginConfig } from 'payload-plugin'

import { mobilizehubPlugin } from 'payload-plugin'

import { STRIPE_TEST_WEBHOOK_SECRET } from '../dev/consts.js'
import { testEmailAdapter } from '../dev/helpers/recordingEmailAdapter.js'

/**
 * The plugin options, kept separate from the plugin so the multi-tenant
 * plugin's collection list can be built from them.
 *
 * Emails are recorded rather than sent, so this app needs no email provider.
 */
export const mobilizehubConfig: MobilizehubPluginConfig = {
  broadcastConfig: {
    batchSize: 10,
    taskSchedule: '* * * * *', // every minute
  },
  email: testEmailAdapter,
  payments: {
    currencies: [{ code: 'NZD', decimals: 2 }],
    stripe:
      process.env.VITEST || !process.env.STRIPE_SECRET_KEY
        ? { secretKey: 'sk_test_unset', webhookSecret: STRIPE_TEST_WEBHOOK_SECRET }
        : {
            secretKey: process.env.STRIPE_SECRET_KEY,
            webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
          },
  },
  tenants: true,
}

export const mobilizehub = mobilizehubPlugin(mobilizehubConfig)
