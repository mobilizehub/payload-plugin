import type { CollectionConfig, Field } from 'payload'

import type { CollectionOverride, MobilizehubPluginConfig } from '../types/index.js'
import type { ActionDefinition } from './definitions.js'

import { createContentCollection } from '../collections/createContentCollection.js'
import { createAutoresponseFields } from '../fields/autoresponse.js'
import { createConfirmationFields } from '../fields/confirmation.js'
import { createContactFieldsConfig } from '../fields/contact-fields.js'
import { getCollectionSlugs } from '../utils/collection-slugs.js'

export type CreateActionCollectionOptions = {
  action: ActionDefinition
  /**
   * Completes "…after they …" in the confirmation description, e.g. 'submit the form'.
   */
  actionPhrase: string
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
  /**
   * Description for the tags field.
   */
  tagsDescription: string
}

/**
 * Creates the collection for an action: a content collection whose Form tab
 * holds the contact fields, confirmation, tags and autoresponse, and whose
 * Submissions tab lists what contacts have submitted.
 */
export const createActionCollection = ({
  action,
  actionPhrase,
  autoresponseRecipient,
  contentFields = [],
  labels,
  overrides,
  pluginConfig,
  submissionsField,
  submissionsLabel,
  submitButtonLabel,
  tagsDescription,
}: CreateActionCollectionOptions): CollectionConfig => ({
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
    tabs: [
      {
        fields: [
          {
            name: 'legend',
            type: 'text',
            localized: true,
          },
          createContactFieldsConfig(),
          {
            name: 'submitButtonLabel',
            type: 'text',
            ...(submitButtonLabel ? { defaultValue: submitButtonLabel } : {}),
            label: 'Submit button label',
            localized: true,
          },
          ...createConfirmationFields({ action: actionPhrase }),
          {
            name: 'tags',
            type: 'relationship',
            admin: {
              description: tagsDescription,
            },
            hasMany: true,
            relationTo: getCollectionSlugs(pluginConfig).tags,
          },
          createAutoresponseFields({
            email: pluginConfig.email,
            recipient: autoresponseRecipient,
          }),
        ],
        label: 'Form',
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
})
