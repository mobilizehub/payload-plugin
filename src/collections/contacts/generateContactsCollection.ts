import type { CollectionConfig, Field } from 'payload'

import iso from 'i18n-iso-countries'

import { authenticated } from '../../access/authenticated.js'
import { type CollectionSlugOverrides, getCollectionSlugs } from '../../utils/collection-slugs.js'

/**
 * Generates country options for the country select field.
 */
const countryOptions = Object.entries(iso.getNames('en', { select: 'official' })).map(
  ([code, name]) => ({
    label: name,
    value: code,
  }),
)

/**
 * Generates the contacts collection configuration.
 * @param contactsConfig
 * @returns CollectionConfig
 *
 * @example
 * ```ts
 * import { generateContactsCollection } from 'path/to/generateContactsCollection';
 *
 * const contactsCollection = generateContactsCollection({
 *   contactsOverrides: {
 *     slug: 'my-contacts',
 *     admin: {
 *       useAsTitle: 'firstName',
 *     },
 *   },
 * });
 * ```
 */
export const generateContactsCollection = (
  contactsConfig: CollectionSlugOverrides,
): CollectionConfig => {
  const defaultFields: Field[] = [
    {
      name: 'tags',
      type: 'relationship',
      admin: {
        position: 'sidebar',
      },
      hasMany: true,
      relationTo: getCollectionSlugs(contactsConfig).tags,
    },
    {
      type: 'tabs',
      tabs: [
        {
          fields: [
            {
              name: 'email',
              type: 'email',
              required: true,
            },
            {
              name: 'emailOptIn',
              type: 'checkbox',
              defaultValue: false,
              label: 'Receive emails',
            },
            {
              name: 'firstName',
              type: 'text',
              label: 'First name',
            },
            {
              name: 'lastName',
              type: 'text',
              label: 'Last name',
            },
            {
              name: 'mobileNumber',
              type: 'text',
              label: 'Mobile number',
            },
            {
              name: 'mobileOptIn',
              type: 'checkbox',
              defaultValue: false,
              label: 'Receive SMS',
            },
          ],
          label: 'Details',
        },
        {
          fields: [
            {
              name: 'address',
              type: 'text',
            },
            {
              name: 'city',
              type: 'text',
            },
            {
              name: 'state',
              type: 'text',
            },
            {
              name: 'zip',
              type: 'text',
            },
            {
              name: 'country',
              type: 'select',
              options: countryOptions,
            },
          ],
          label: 'Location',
        },
        {
          fields: [
            {
              name: 'formSubmissions',
              type: 'join',
              admin: {
                description: 'Form submissions made by this contact',
              },
              collection: getCollectionSlugs(contactsConfig).formSubmissions,
              label: 'Form submissions',
              on: 'contact',
            },
          ],
          label: 'Submissions',
        },
        /**
         * @todo Enable transactions relationship when transactions collection is available.
         */
        // {
        //   fields: [
        //     {
        //       name: 'transactions',
        //       type: 'join',
        //       admin: {
        //         description: 'Transactions made by this contact',
        //       },
        //       collection: 'transactions',
        //       on: 'contact',
        //     },
        //   ],
        //   label: 'Transactions',
        // },
      ],
    },
  ]

  const config: CollectionConfig = {
    // Payload 4 keeps version history by default; these records don't need it.
    versions: false,
    ...(contactsConfig.contactsOverrides || {}),
    slug: getCollectionSlugs(contactsConfig).contacts,
    access: {
      read: authenticated,
      ...(contactsConfig.contactsOverrides?.access || {}),
    },
    admin: {
      useAsTitle: contactsConfig.contactsOverrides?.admin?.useAsTitle || 'email',
      ...(contactsConfig.contactsOverrides?.admin || {}),
    },
    fields: contactsConfig.contactsOverrides?.fields
      ? contactsConfig.contactsOverrides.fields({ defaultFields })
      : defaultFields,
  }
  return config
}
