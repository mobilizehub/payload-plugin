import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createSubmissionsCollection } from '../../actions/createSubmissionsCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'

export const generateFormSubmissionsCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createSubmissionsCollection({
    action: getActionDefinitions(pluginConfig).forms,
    labels: {
      plural: 'Form submissions',
      singular: 'Form submission',
    },
    overrides: pluginConfig.formSubmissionsOverrides,
    pluginConfig,
  })
