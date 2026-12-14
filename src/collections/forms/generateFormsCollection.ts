import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createActionCollection } from '../../actions/createActionCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'

export const generateFormsCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createActionCollection({
    action: getActionDefinitions(pluginConfig).forms,
    actionPhrase: 'submit the form',
    autoresponseRecipient: 'submitter',
    overrides: pluginConfig.formsOverrides,
    pluginConfig,
    submissionsField: 'formSubmissions',
    submissionsLabel: 'Submissions',
    tagsDescription: 'Tag all contacts submitted via this form with these tags.',
  })
