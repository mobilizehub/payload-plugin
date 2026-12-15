import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createActionCollection } from '../../actions/createActionCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'

export const generatePetitionsCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createActionCollection({
    action: getActionDefinitions(pluginConfig).petitions,
    actionPhrase: 'sign the petition',
    autoresponseRecipient: 'signer',
    contentFields: [
      {
        name: 'target',
        type: 'text',
        admin: {
          description: 'The person or organisation the petition is addressed to.',
        },
        label: 'Petition target',
      },
      {
        name: 'ask',
        type: 'textarea',
        admin: {
          description: 'What the petition is asking for.',
        },
        label: 'Petition ask',
      },
      {
        name: 'goal',
        type: 'number',
        admin: {
          description: 'The number of signatures this petition is aiming for.',
        },
        label: 'Signature goal',
        min: 1,
      },
    ],
    overrides: pluginConfig.petitionsOverrides,
    pluginConfig,
    submissionsField: 'petitionSignatures',
    submissionsLabel: 'Signatures',
    submitButtonLabel: 'Sign Petition',
    tagsDescription: 'Tag all contacts who sign this petition with these tags.',
  })
