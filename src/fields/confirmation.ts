import type { Field } from 'payload'

export type CreateConfirmationFieldsOptions = {
  /**
   * Completes "…redirect to a different page after they …", e.g. 'submit the form'.
   */
  action: string
}

/**
 * A redirect URL must be a site-relative path or an http(s) URL, so editors
 * can't send contacts to `javascript:` or other unsafe schemes.
 */
export const isValidRedirectURL = (value: string): boolean => {
  if (value.startsWith('/') && !value.startsWith('//')) {
    return true
  }

  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Creates the fields that decide what a contact sees after taking an action:
 * an on-page message, or a redirect to a URL.
 */
export const createConfirmationFields = ({ action }: CreateConfirmationFieldsOptions): Field[] => [
  {
    name: 'confirmationType',
    type: 'radio',
    admin: {
      description: `Choose whether to display an on-page message or redirect to a different page after they ${action}.`,
      layout: 'horizontal',
    },
    defaultValue: 'message',
    label: 'Confirmation type',
    options: [
      { label: 'Message', value: 'message' },
      { label: 'Redirect', value: 'redirect' },
    ],
  },
  {
    name: 'confirmationMessage',
    type: 'richText',
    admin: {
      condition: (_, siblingData) => siblingData?.confirmationType === 'message',
    },
    label: 'Confirmation message',
    localized: true,
  },
  {
    name: 'url',
    type: 'text',
    admin: {
      condition: (_, siblingData) => siblingData?.confirmationType === 'redirect',
      description: 'A path on this site, such as /thank-you, or a full URL.',
    },
    label: 'URL to redirect to',
    validate: (value: null | string | undefined, { siblingData }: { siblingData: unknown }) => {
      const { confirmationType } = (siblingData ?? {}) as { confirmationType?: string }

      if (confirmationType !== 'redirect') {
        return true
      }

      if (!value) {
        return 'A redirect needs a URL'
      }

      return isValidRedirectURL(value)
        ? true
        : 'Enter a path starting with / or a URL starting with http:// or https://'
    },
  },
]
