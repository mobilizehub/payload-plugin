import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createSubmissionsCollection } from '../../actions/createSubmissionsCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'

export const generatePetitionSignaturesCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createSubmissionsCollection({
    action: getActionDefinitions(pluginConfig).petitions,
    dataDescription: 'The raw data submitted with the petition signature.',
    defaultColumns: ['id', 'petition', 'contact', 'createdAt'],
    labels: {
      plural: 'Petition signatures',
      singular: 'Petition signature',
    },
    overrides: pluginConfig.petitionSignaturesOverrides,
    pluginConfig,
  })
