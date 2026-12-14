import type { CollectionConfig, Field } from 'payload'

import { type CollectionSlugOverrides, getCollectionSlugs } from '../../utils/collection-slugs.js'

export const generateUnsubscribeTokensCollection = (pluginConfig: CollectionSlugOverrides = {}) => {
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
  }

  return config
}
