import type { MobilizehubPluginConfig, PaymentsConfig } from '../types/index.js'

/**
 * The plugin config once payments are known to be on.
 */
export type PaymentsPluginConfig = { payments: PaymentsConfig } & MobilizehubPluginConfig

/**
 * Fundraisers are on whenever payments are, unless turned off.
 */
export const fundraisersEnabled = ({
  payments,
}: Pick<MobilizehubPluginConfig, 'payments'>): boolean =>
  Boolean(payments) && payments?.fundraisers !== false
