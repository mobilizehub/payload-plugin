import type { CollectionBeforeDeleteHook, CollectionConfig, Field } from 'payload'

import { APIError } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'

/**
 * The memberships contacts can hold. Any action can name one, and the
 * contacts who take it become members.
 */
export const generateMembershipsCollection = (
  pluginConfig: MobilizehubPluginConfig,
): CollectionConfig => {
  const slugs = getCollectionSlugs(pluginConfig)
  const overrides = pluginConfig.membershipsOverrides

  // A membership contacts hold can't be deleted.
  const refuseDeleteInUse: CollectionBeforeDeleteHook = async ({ id, req }) => {
    const { totalDocs } = await req.payload.count({
      collection: slugs.members,
      overrideAccess: true,
      req,
      where: { membership: { equals: id } },
    })

    if (totalDocs) {
      throw new APIError(
        `This membership has ${totalDocs} members, so it can't be deleted`,
        400,
      )
    }
  }

  const defaultFields: Field[] = [
    {
      type: 'tabs',
      tabs: [
        {
          fields: [
            { name: 'name', type: 'text', required: true },
            { name: 'description', type: 'textarea' },
          ],
          label: 'Details',
        },
        {
          fields: [
            {
              name: 'members',
              type: 'join',
              admin: { defaultColumns: ['contact', 'status', 'startedAt', 'endsAt', 'source'] },
              collection: slugs.members,
              on: 'membership',
            },
          ],
          label: 'Members',
        },
      ],
    },
  ]

  return {
    // Payload 4 keeps version history by default; overrides can turn it back on.
    versions: false,
    ...(overrides || {}),
    slug: slugs.memberships,
    access: {
      create: authenticated,
      delete: authenticated,
      read: authenticated,
      update: authenticated,
      ...(overrides?.access || {}),
    },
    admin: {
      defaultColumns: ['name', 'description'],
      useAsTitle: 'name',
      ...(overrides?.admin || {}),
    },
    fields: overrides?.fields ? overrides.fields({ defaultFields }) : defaultFields,
    hooks: {
      ...(overrides?.hooks || {}),
      beforeDelete: [refuseDeleteInUse, ...(overrides?.hooks?.beforeDelete || [])],
    },
    labels: {
      plural: 'Memberships',
      singular: 'Membership',
      ...overrides?.labels,
    },
  }
}
