import type { CollectionConfig, Field } from 'payload'

import { type CollectionSlugOverrides, getCollectionSlugs } from '../../utils/collection-slugs.js'

export const generateUnsubscribeTokensCollection = (pluginConfig: CollectionSlugOverrides) => {
  const defaultFields: Field[] = [
    {
      name: 'id',
      type: 'text',
      required: true,
      unique: true,
    },
    {
      name: 'emailId',
      type: 'relationship',
      relationTo: getCollectionSlugs(pluginConfig).emails,
    },
  ]

  const config: CollectionConfig = {
    // Only the plugin writes these, so there's no user to record.
    authorship: false,
    // Payload 4 keeps version history by default; these records don't need it.
    slug: getCollectionSlugs(pluginConfig).emailUnsubscribeTokens,
    access: {
      create: () => false,
      delete: () => false,
      read: () => false,
      update: () => false,
    },
    admin: {
      hidden: true,
    },
    fields: defaultFields,
    versions: false,
  }

  return config
}
