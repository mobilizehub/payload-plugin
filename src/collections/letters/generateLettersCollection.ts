import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createActionCollection } from '../../actions/createActionCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'
import { isValidEmail } from '../../utils/email.js'

export const generateLettersCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createActionCollection({
    action: getActionDefinitions(pluginConfig).letters,
    autoresponseRecipient: 'sender',
    contentFields: [
      {
        name: 'target',
        type: 'text',
        label: 'Recipient name',
      },
      {
        name: 'subject',
        type: 'text',
        label: 'Letter subject',
      },
      {
        name: 'body',
        type: 'textarea',
        label: 'Letter body',
      },
      {
        name: 'goal',
        type: 'number',
        label: 'Letter goal',
        min: 1,
      },
    ],
    labels: {
      plural: 'Letters',
      singular: 'Letter',
    },
    overrides: pluginConfig.lettersOverrides,
    pluginConfig,
    settingsFields: [
      {
        name: 'email',
        type: 'text',
        label: 'Recipient email',
        required: true,
        validate: (value: null | string | undefined) => {
          if (!value || !isValidEmail(value)) {
            return 'Please enter a valid email address'
          }
          return true
        },
      },
      {
        name: 'editable',
        type: 'checkbox',
        label: 'Let senders edit the subject and body',
      },
    ],
    submissionsField: 'letterSubmissions',
    submissionsLabel: 'Submissions',
    submitButtonLabel: 'Send Letter',
  })
