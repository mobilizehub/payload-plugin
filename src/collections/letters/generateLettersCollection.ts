import type { MobilizehubPluginConfig } from '../../types/index.js'

import { createActionCollection } from '../../actions/createActionCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'
import { isValidEmail } from '../../utils/email.js'

export const generateLettersCollection = (pluginConfig: MobilizehubPluginConfig) =>
  createActionCollection({
    action: getActionDefinitions(pluginConfig).letters,
    actionPhrase: 'send the letter',
    autoresponseRecipient: 'sender',
    contentFields: [
      {
        name: 'target',
        type: 'text',
        admin: {
          description: 'Who or what is this letter addressed to?',
        },
        label: 'Letter target',
      },
      {
        name: 'email',
        type: 'text',
        admin: {
          description: 'What is the email of the target this letter is addressed to?',
        },
        label: 'Letter email',
        validate: (value: null | string | undefined) => {
          if (!value || !isValidEmail(value)) {
            return 'Please enter a valid email address'
          }
          return true
        },
      },
      {
        name: 'subject',
        type: 'text',
        admin: {
          description: 'The subject of the letter.',
        },
        label: 'Letter subject',
      },
      {
        name: 'body',
        type: 'textarea',
        admin: {
          description: 'The body of the letter.',
        },
        label: 'Letter body',
      },
      {
        name: 'editable',
        type: 'checkbox',
        label: 'Allow the subject and body to be edited.',
      },
      {
        name: 'goal',
        type: 'number',
        admin: {
          description: 'The target number of letters for this campaign.',
        },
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
    submissionsField: 'letterSubmissions',
    submissionsLabel: 'Submissions',
    submitButtonLabel: 'Send Letter',
    tagsDescription: 'Tag all contacts who send this letter with these tags.',
  })
