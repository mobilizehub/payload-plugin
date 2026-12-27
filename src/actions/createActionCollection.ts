import type { CollectionConfig, Field } from 'payload'

import type { CollectionOverride, MobilizehubPluginConfig } from '../types/index.js'
import type { ActionDefinition } from './definitions.js'

import { createContentCollection } from '../collections/createContentCollection.js'
import { createAutoresponseFields } from '../fields/autoresponse.js'
import { createConfirmationFields } from '../fields/confirmation.js'
import { createContactFieldsConfig } from '../fields/contact-fields.js'
import { createMembershipField, membershipsEnabled } from '../memberships/config.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'

export type CreateActionCollectionOptions = {
  action: ActionDefinition
  /**
   * Who receives the autoresponse, e.g. 'submitter'.
   */
  autoresponseRecipient: string
  /**
   * Fields unique to this action, shown in the Content tab after the headline
   * and content.
   */
  contentFields?: Field[]
  labels?: CollectionConfig['labels']
  overrides?: CollectionOverride
  pluginConfig: MobilizehubPluginConfig
  /**
   * Fields shown first on the Settings tab, such as a donation's amounts.
   */
  settingsFields?: Field[]
  /**
   * Extra fields shown in the sidebar, such as a donation's Stripe product.
   */
  sidebarFields?: Field[]
  /**
   * The join field listing this action's submissions, e.g. 'formSubmissions'.
   */
  submissionsField: string
  /**
   * The label for the submissions tab, e.g. 'Signatures'.
   */
  submissionsLabel: string
  /**
   * The submit button's default label.
   */
  submitButtonLabel?: string
}

/**
 * Creates the collection for an action: a content collection with a Settings
 * tab for how the action works (such as a donation's amounts) and the tags and
 * membership given to contacts, a Form tab holding the contact fields and confirmation,
 * an Autoresponse tab, and a Submissions tab listing what contacts have
 * submitted.
 */
export const createActionCollection = ({
  action,
  autoresponseRecipient,
  contentFields = [],
  labels,
  overrides,
  pluginConfig,
  settingsFields = [],
  sidebarFields,
  submissionsField,
  submissionsLabel,
  submitButtonLabel,
}: CreateActionCollectionOptions): CollectionConfig => {
  const tagsField: Field = {
    name: 'tags',
    type: 'relationship',
    hasMany: true,
    label: 'Tag contacts with',
    relationTo: getCollectionSlugs(pluginConfig).tags,
  }

  return {
    // Payload 4 keeps version history by default; overrides can turn it back on.
    versions: overrides?.versions ?? false,
    ...createContentCollection({
      slug: action.collectionSlug,
      contentFields: [
        {
          name: 'headline',
          type: 'text',
          label: 'Headline',
        },
        {
          name: 'content',
          type: 'richText',
          label: 'Content',
        },
        ...contentFields,
      ],
      labels,
      overrides,
      sidebarFields,
      tabs: [
        {
          fields: [
            ...settingsFields,
            tagsField,
            ...(membershipsEnabled(pluginConfig) ? [createMembershipField(pluginConfig)] : []),
          ],
          label: 'Settings',
        },
        {
          fields: [
            {
              name: 'legend',
              type: 'text',
            },
            createContactFieldsConfig(),
            {
              name: 'submitButtonLabel',
              type: 'text',
              ...(submitButtonLabel ? { defaultValue: submitButtonLabel } : {}),
              label: 'Submit button label',
            },
            ...createConfirmationFields(),
          ],
          label: 'Form',
        },
        {
          fields: [
            createAutoresponseFields({
              email: pluginConfig.email,
              recipient: autoresponseRecipient,
            }),
          ],
          label: 'Autoresponse',
        },
        {
          fields: [
            {
              name: submissionsField,
              type: 'join',
              collection: action.submissionsSlug,
              label: submissionsLabel,
              on: action.relationField,
            },
          ],
          label: submissionsLabel,
        },
      ],
    }),
  }
}
