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
      defaultValue: false,
      label: `Automatically send ${recipient} an email.`,
    },
    {
      name: 'fromName',
      type: 'text',
      defaultValue: ({ req }) => email(req).defaultFromName || '',
      label: 'From name',
      required: true,
    },
    {
      name: 'fromAddress',
      type: 'text',
      admin: {
        readOnly: true,
      },
      defaultValue: ({ req }) => email(req).defaultFromAddress || '',
      label: 'From address',
      required: true,
    },
    {
      name: 'replyTo',
      type: 'text',
      label: 'Reply to',
    },
    {
      name: 'subject',
      type: 'text',
    },
    {
      name: 'previewText',
      type: 'text',
      label: 'Preview text',
    },
    {
      name: 'content',
      type: 'richText',
    },
  ],
  label: false,
})
