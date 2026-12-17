import type { MobilizehubPluginConfig, PaymentsConfig } from '../types/index.js'

/**
 * The plugin config once payments are known to be on.
 */
export type PaymentsPluginConfig = { payments: PaymentsConfig } & MobilizehubPluginConfig
