import type { MobilizehubPluginConfig, PaymentsConfig } from '../types/index.js'

/**
 * The plugin config once payments are known to be on.
 */
export type PaymentsPluginConfig = { payments: PaymentsConfig } & MobilizehubPluginConfig

/**
 * Donations are on whenever payments are, unless turned off.
 */
export const donationsEnabled = ({
  payments,
}: Pick<MobilizehubPluginConfig, 'payments'>): boolean =>
  Boolean(payments) && payments?.donations !== false
