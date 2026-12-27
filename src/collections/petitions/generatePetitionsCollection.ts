import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createActionCollection } from '../../actions/createActionCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'

export const generatePetitionsCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createActionCollection({
    action: getActionDefinitions(pluginConfig).petitions,
    autoresponseRecipient: 'signer',
    contentFields: [
      {
        name: 'target',
        type: 'text',
        label: 'Petition target',
      },
      {
        name: 'ask',
        type: 'textarea',
        label: 'Petition ask',
      },
      {
        name: 'goal',
        type: 'number',
        label: 'Signature goal',
        min: 1,
      },
    ],
    overrides: pluginConfig.petitionsOverrides,
    pluginConfig,
    submissionsField: 'petitionSignatures',
    submissionsLabel: 'Signatures',
    submitButtonLabel: 'Sign Petition',
  })
