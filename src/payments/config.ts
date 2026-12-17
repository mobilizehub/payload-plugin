import type { MobilizehubPluginConfig } from '../types/index.js'

/**
 * Fundraisers are on whenever payments are, unless turned off.
 */
export const donationsEnabled = ({ payments }: Pick<MobilizehubPluginConfig, 'payments'>): boolean =>
  Boolean(payments) && payments?.donations !== false
