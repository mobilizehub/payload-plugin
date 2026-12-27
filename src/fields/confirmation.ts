import type { Field } from 'payload'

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
export const createConfirmationFields = (): Field[] => [
  {
    name: 'confirmationType',
    type: 'radio',
    admin: {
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
  },
  {
    name: 'url',
    type: 'text',
    admin: {
      condition: (_, siblingData) => siblingData?.confirmationType === 'redirect',
      placeholder: '/thank-you or https://example.org/thank-you',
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
