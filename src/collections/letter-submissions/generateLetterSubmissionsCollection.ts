import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createSubmissionsCollection } from '../../actions/createSubmissionsCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'
import { createDeliverLetterHook } from './hooks/deliverLetter.js'

export const generateLetterSubmissionsCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createSubmissionsCollection({
    action: getActionDefinitions(pluginConfig).letters,
    afterChange: [createDeliverLetterHook(pluginConfig)],
    defaultColumns: ['id', 'letter', 'contact', 'createdAt'],
    extraFields: [
      {
        name: 'subject',
        type: 'text',
        admin: {
          readOnly: true,
        },
      },
      {
        name: 'body',
        type: 'textarea',
        admin: {
          readOnly: true,
        },
      },
      {
        name: 'edited',
        type: 'checkbox',
        admin: {
          readOnly: true,
        },
        label: 'Edited by sender',
      },
    ],
    fieldsAfterData: [
      {
        name: 'email',
        type: 'relationship',
        admin: {
          readOnly: true,
        },
        label: 'Sent email',
        relationTo: getCollectionSlugs(pluginConfig).emails,
      },
    ],
    labels: {
      plural: 'Letter submissions',
      singular: 'Letter submission',
    },
    overrides: pluginConfig.letterSubmissionsOverrides,
    pluginConfig,
  })
