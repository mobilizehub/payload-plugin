import type { CollectionConfig, Field } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'
import { createProcessFormSubmissionHook } from './hooks/processFormSubmission.js'
import { createSendAutoresponseHook } from './hooks/sendAutoresponse.js'

export const generateFormSubmissionsCollection = (
  formSubmissionsConfig: MobilizehubPluginConfig,
) => {
  const defaultFields: Field[] = [
    {
      name: 'form',
      type: 'relationship',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      relationTo: getCollectionSlugs(formSubmissionsConfig).forms,
      required: true,
    },
    {
      name: 'contact',
      type: 'relationship',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      relationTo: getCollectionSlugs(formSubmissionsConfig).contacts,
    },
    {
      name: 'createdAt',
      type: 'date',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'data',
      type: 'json',
      label: 'Data',
    },
  ]

  const config: CollectionConfig = {
    ...(formSubmissionsConfig.formSubmissionsOverrides || {}),
    slug: getCollectionSlugs(formSubmissionsConfig).formSubmissions,
    access: {
      create: () => false,
      read: authenticated,
      update: () => false,
      ...(formSubmissionsConfig.formSubmissionsOverrides?.access || {}),
    },
    admin: {
      ...(formSubmissionsConfig.formSubmissionsOverrides?.admin || {}),
      hidden: formSubmissionsConfig.formSubmissionsOverrides?.admin?.hidden ?? true,
    },
    fields: formSubmissionsConfig.formSubmissionsOverrides?.fields
      ? formSubmissionsConfig.formSubmissionsOverrides.fields({ defaultFields })
      : defaultFields,
    hooks: {
      ...(formSubmissionsConfig.formSubmissionsOverrides?.hooks || {}),
      afterChange: [
        createSendAutoresponseHook(formSubmissionsConfig),
        ...(formSubmissionsConfig.formSubmissionsOverrides?.hooks?.afterChange || []),
      ],
      beforeChange: [
        createProcessFormSubmissionHook(formSubmissionsConfig),
        ...(formSubmissionsConfig.formSubmissionsOverrides?.hooks?.beforeChange || []),
      ],
    },
  }

  return config
}
