import type { CollectionAfterChangeHook, CollectionConfig, Field } from 'payload'

import type { CollectionOverride, MobilizehubPluginConfig } from '../types/index.js'
import type { ActionDefinition } from './definitions.js'

import { authenticated } from '../access/authenticated.js'
import { membershipsEnabled } from '../memberships/config.js'
import { createSubmissionMembershipHook } from '../memberships/hooks.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { createProcessSubmissionHook } from './hooks/processSubmission.js'
import { createSendAutoresponseHook } from './hooks/sendAutoresponse.js'

export type CreateSubmissionsCollectionOptions = {
  action: ActionDefinition
  /**
   * afterChange hooks that run before the autoresponse, such as delivering a letter.
   */
  afterChange?: CollectionAfterChangeHook[]
  defaultColumns?: string[]
  /**
   * Fields unique to this action's submissions, placed between the sidebar
   * fields and `data`.
   */
  extraFields?: Field[]
  /**
   * Fields placed after `data`.
   */
  fieldsAfterData?: Field[]
  labels?: CollectionConfig['labels']
  overrides?: CollectionOverride
  pluginConfig: MobilizehubPluginConfig
}

/**
 * Creates the collection that stores what contacts submit for an action.
 *
 * Submissions are created only by the plugin's endpoint, read only by logged-in
 * users, and never updated. Creating one links or creates the contact, applies
 * the action's tags and membership, and sends the autoresponse.
 */
export const createSubmissionsCollection = ({
  action,
  afterChange = [],
  defaultColumns,
  extraFields = [],
  fieldsAfterData = [],
  labels,
  overrides,
  pluginConfig,
}: CreateSubmissionsCollectionOptions): CollectionConfig => {
  const defaultFields: Field[] = [
    {
      name: action.relationField,
      type: 'relationship',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      relationTo: action.collectionSlug,
      required: true,
    },
    {
      name: 'contact',
      type: 'relationship',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      relationTo: getCollectionSlugs(pluginConfig).contacts,
    },
    {
      name: 'createdAt',
      type: 'date',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Created at',
    },
    ...extraFields,
    {
      name: 'data',
      type: 'json',
      label: 'Data',
    },
    ...fieldsAfterData,
  ]

  return {
    // Only the plugin writes these, so there's no user to record.
    authorship: false,
    // Payload 4 keeps version history by default; these records don't need it.
    versions: false,
    ...(overrides || {}),
    ...(labels || overrides?.labels ? { labels: { ...labels, ...overrides?.labels } } : {}),
    slug: action.submissionsSlug,
    access: {
      // Created only through the plugin's endpoint
      create: () => false,
      read: authenticated,
      update: () => false,
      ...(overrides?.access || {}),
    },
    admin: {
      ...(overrides?.admin || {}),
      ...(defaultColumns || overrides?.admin?.defaultColumns
        ? { defaultColumns: overrides?.admin?.defaultColumns || defaultColumns }
        : {}),
      hidden: overrides?.admin?.hidden ?? true,
    },
    fields: overrides?.fields ? overrides.fields({ defaultFields }) : defaultFields,
    hooks: {
      ...(overrides?.hooks || {}),
      afterChange: [
        ...afterChange,
        ...(membershipsEnabled(pluginConfig)
          ? [createSubmissionMembershipHook(pluginConfig, action)]
          : []),
        createSendAutoresponseHook(pluginConfig, action),
        ...(overrides?.hooks?.afterChange || []),
      ],
      beforeChange: [
        createProcessSubmissionHook(pluginConfig, action),
        ...(overrides?.hooks?.beforeChange || []),
      ],
    },
  }
}
