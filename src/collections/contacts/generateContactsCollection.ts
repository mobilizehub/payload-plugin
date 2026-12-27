import type { CollectionConfig, Field } from 'payload'

import iso from 'i18n-iso-countries'

import type { MobilizehubPluginConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { membershipsEnabled } from '../../memberships/config.js'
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
  contactsConfig: CollectionSlugOverrides &
    Pick<MobilizehubPluginConfig, 'letters' | 'memberships' | 'payments' | 'petitions'>,
): CollectionConfig => {
  const slugs = getCollectionSlugs(contactsConfig)

  const defaultFields: Field[] = [
    {
      name: 'tags',
      type: 'relationship',
      admin: {
        position: 'sidebar',
      },
      hasMany: true,
      relationTo: slugs.tags,
    },
    ...(contactsConfig.payments
      ? [
          {
            name: 'stripeCustomerId',
            type: 'text',
            // Only the plugin sets it, from Stripe.
            access: { create: () => false, update: () => false },
            admin: {
              condition: (data) => Boolean(data?.stripeCustomerId),
              position: 'sidebar',
              readOnly: true,
            },
            index: true,
            label: 'Stripe customer',
          } satisfies Field,
        ]
      : []),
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
              collection: slugs.formSubmissions,
              label: 'Form submissions',
              on: 'contact',
            },
            ...(contactsConfig.petitions !== false
              ? [
                  {
                    name: 'petitionSignatures',
                    type: 'join',
                    collection: slugs.petitionSignatures,
                    label: 'Petition signatures',
                    on: 'contact',
                  } satisfies Field,
                ]
              : []),
            ...(contactsConfig.letters !== false
              ? [
                  {
                    name: 'letterSubmissions',
                    type: 'join',
                    collection: slugs.letterSubmissions,
                    label: 'Letter submissions',
                    on: 'contact',
                  } satisfies Field,
                ]
              : []),
          ],
          label: 'Submissions',
        },
        ...(contactsConfig.payments
          ? [
              {
                fields: [
                  {
                    name: 'transactions',
                    type: 'join',
                    admin: {
                      defaultColumns: ['id', 'amount', 'status', 'source', 'createdAt'],
                    },
                    collection: slugs.transactions,
                    on: 'contact',
                  } satisfies Field,
                ],
                label: 'Transactions',
              },
            ]
          : []),
        ...(membershipsEnabled(contactsConfig)
          ? [
              {
                fields: [
                  {
                    name: 'memberships',
                    type: 'join',
                    admin: { defaultColumns: ['membership', 'status', 'startedAt', 'endsAt', 'source'] },
                    collection: slugs.members,
                    on: 'contact',
                  } satisfies Field,
                ],
                label: 'Memberships',
              },
            ]
          : []),
      ],
    },
  ]

  const config: CollectionConfig = {
    // Payload 4 keeps version history by default; these records don't need it.
    versions: false,
    ...(contactsConfig.contactsOverrides || {}),
    slug: slugs.contacts,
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
