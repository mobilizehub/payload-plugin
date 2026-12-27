import type { Field } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { donationsEnabled } from '../payments/config.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'

/**
 * Memberships are on unless turned off.
 */
export const membershipsEnabled = ({
  memberships,
}: Pick<MobilizehubPluginConfig, 'memberships'>): boolean => memberships !== false

/**
 * The collections whose records can make a contact a member: each action's
 * submissions, and the transactions of donations.
 */
export const membershipSubmissionSlugs = (pluginConfig: MobilizehubPluginConfig): string[] => {
  const slugs = getCollectionSlugs(pluginConfig)

  return [
    slugs.formSubmissions,
    ...(pluginConfig.petitions !== false ? [slugs.petitionSignatures] : []),
    ...(pluginConfig.letters !== false ? [slugs.letterSubmissions] : []),
    ...(donationsEnabled(pluginConfig) ? [slugs.transactions] : []),
  ]
}

/**
 * The field on an action that makes the contacts who take it members.
 */
export const createMembershipField = (pluginConfig: MobilizehubPluginConfig): Field => ({
  name: 'membership',
  type: 'relationship',
  label: 'Give membership',
  relationTo: getCollectionSlugs(pluginConfig).memberships,
})
