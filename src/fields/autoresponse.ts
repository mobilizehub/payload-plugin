import type { GroupField } from 'payload'

import type { EmailAdapter } from '../types/index.js'

export type CreateAutoresponseFieldsOptions = {
  /**
   * The email adapter, which supplies the default from name and address.
   */
  email: EmailAdapter
  /**
   * Who receives the autoresponse, e.g. 'submitter' or 'signer'.
   */
  recipient: string
}

/**
 * Creates the `autoresponse` group: an optional email sent to the contact
 * after they take an action.
 */
export const createAutoresponseFields = ({
  email,
  recipient,
}: CreateAutoresponseFieldsOptions): GroupField => ({
  name: 'autoresponse',
  type: 'group',
  fields: [
    {
      name: 'enabled',
      type: 'checkbox',
      admin: {
        style: {
          marginTop: '1.5rem',
        },
      },
      defaultValue: false,
      label: `Automatically send an autoresponse email to the ${recipient}`,
    },
    {
      name: 'fromName',
      type: 'text',
      defaultValue: ({ req }) => email(req).defaultFromName || '',
      label: 'Name',
      required: true,
    },
    {
      name: 'fromAddress',
      type: 'text',
      admin: {
        description: 'The from address is set in the email configuration.',
        readOnly: true,
      },
      defaultValue: ({ req }) => email(req).defaultFromAddress || '',
      label: 'Address',
      required: true,
    },
    {
      name: 'replyTo',
      type: 'text',
      localized: true,
    },
    {
      name: 'subject',
      type: 'text',
      localized: true,
    },
    {
      name: 'previewText',
      type: 'text',
      localized: true,
    },
    {
      name: 'content',
      type: 'richText',
      localized: true,
    },
  ],
})
