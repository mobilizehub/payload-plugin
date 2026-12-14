import type { TextField } from 'payload'

/**
 * Lowercases a string and collapses anything that isn't a letter or digit into
 * single hyphens, trimming them from the ends.
 */
const slugify = (input: string): string =>
  input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/**
 * Creates a 'slug' text field configuration for a Collection.
 * The slug is generated from the document's `name` if not provided, and is
 * normalised and validated to ensure it is URL-friendly.
 */
export const createSlugField = (): TextField => {
  const field: TextField = {
    name: 'slug',
    type: 'text',
    admin: {
      position: 'sidebar',
    },
    hooks: {
      // Runs before validation: the field is required, so a slug generated any
      // later would never be seen by the required check.
      beforeValidate: [
        ({ siblingData, value }) => {
          if (typeof value === 'string' && value.trim()) {
            return slugify(value)
          }

          // `name` sits beside `slug`, so this holds even inside a named tab or group.
          const name = (siblingData as { name?: unknown } | undefined)?.name

          return typeof name === 'string' && name.trim() ? slugify(name) : value
        },
      ],
    },
    required: true,
    unique: true,
    validate: (value: null | string | undefined) => {
      /**
       * Custom validation to ensure slug format
       */
      if (value && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
        return 'Slug must be lowercase and can only contain letters, numbers, and hyphens.'
      }

      return true
    },
  }

  return field
}
