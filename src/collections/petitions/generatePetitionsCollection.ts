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
          description: 'Who or what is this petition addressed to?',
        },
        label: 'Petition Target',
      },
      {
        name: 'ask',
        type: 'textarea',
        admin: {
          description: 'What is this petition asking for or demanding?',
        },
        label: 'Petition Ask',
      },
      {
        name: 'goal',
        type: 'number',
        admin: {
          description: 'The target number of signatures for this petition.',
        },
        label: 'Signature Goal',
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
