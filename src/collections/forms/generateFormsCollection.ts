import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createActionCollection } from '../../actions/createActionCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'

export const generateFormsCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createActionCollection({
    action: getActionDefinitions(pluginConfig).forms,
    autoresponseRecipient: 'submitter',
    overrides: pluginConfig.formsOverrides,
    pluginConfig,
    submissionsField: 'formSubmissions',
    submissionsLabel: 'Submissions',
  })
