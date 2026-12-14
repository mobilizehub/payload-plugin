import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createSubmissionsCollection } from '../../actions/createSubmissionsCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'
import { createDeliverLetterHook } from './hooks/deliverLetter.js'

export const generateLetterSubmissionsCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createSubmissionsCollection({
    action: getActionDefinitions(pluginConfig).letters,
    afterChange: [createDeliverLetterHook(pluginConfig)],
    dataDescription: 'The raw data submitted with the letter.',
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
          description: 'The final letter text that was sent to the target.',
          readOnly: true,
        },
      },
      {
        name: 'edited',
        type: 'checkbox',
        admin: {
          description: 'Whether the sender changed the letter template before sending.',
          readOnly: true,
        },
      },
    ],
    fieldsAfterData: [
      {
        name: 'email',
        type: 'relationship',
        admin: {
          description: 'The delivery record for the letter sent to the target.',
          readOnly: true,
        },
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
