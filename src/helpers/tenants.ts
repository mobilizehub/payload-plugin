import type { CollectionSlug } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { membershipsEnabled } from '../memberships/config.js'
import { donationsEnabled } from '../payments/config.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'

/**
 * The slugs of the plugin's collections that belong to a tenant, for whichever
 * features are turned on.
 *
 * Unsubscribe tokens are left out: they're internal, and each one points to an
 * email that already belongs to a tenant.
 */
export const tenantCollectionSlugs = (pluginConfig: MobilizehubPluginConfig): CollectionSlug[] => {
  const slugs = getCollectionSlugs(pluginConfig)

  return [
    slugs.tags,
    slugs.contacts,
    slugs.broadcasts,
    slugs.emails,
    slugs.forms,
    slugs.formSubmissions,
    ...(pluginConfig.petitions !== false ? [slugs.petitions, slugs.petitionSignatures] : []),
    ...(pluginConfig.letters !== false ? [slugs.letters, slugs.letterSubmissions] : []),
    ...(pluginConfig.payments ? [slugs.transactions] : []),
    ...(donationsEnabled(pluginConfig) ? [slugs.donations] : []),
    ...(membershipsEnabled(pluginConfig) ? [slugs.memberships, slugs.members] : []),
  ]
}

/**
 * The plugin's collections in the shape `@payloadcms/plugin-multi-tenant`
 * takes for its `collections` option, so the list can't fall out of step with
 * the features that are turned on.
 *
 * @example
 * plugins: [
 *   mobilizehubPlugin(mobilizehubConfig),
 *   multiTenantPlugin({
 *     collections: { ...mobilizehubTenantCollections(mobilizehubConfig), pages: {} },
 *   }),
 * ]
 */
export const mobilizehubTenantCollections = (
  pluginConfig: MobilizehubPluginConfig,
): Record<CollectionSlug, Record<string, never>> =>
  Object.fromEntries(tenantCollectionSlugs(pluginConfig).map((slug) => [slug, {}]))
