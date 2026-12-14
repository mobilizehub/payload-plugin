import type { Field } from 'payload'

/**
 * Definitions for each contact field, including default required status and label.
 */
export const CONTACT_FIELD_DEFINITIONS = [
  { name: 'email', defaultLabel: 'Email', defaultRequired: true, label: 'Email' },
  {
    name: 'emailOptIn',
    defaultLabel: 'Receive emails',
    defaultRequired: false,
    label: 'Email opt-in',
  },
  { name: 'firstName', defaultLabel: 'First name', defaultRequired: false, label: 'First name' },
  { name: 'lastName', defaultLabel: 'Last name', defaultRequired: false, label: 'Last name' },
  {
    name: 'mobileNumber',
    defaultLabel: 'Mobile number',
    defaultRequired: false,
    label: 'Mobile number',
  },
  {
    name: 'mobileOptIn',
    defaultLabel: 'Receive SMS',
    defaultRequired: false,
    label: 'Mobile opt-in',
  },
  { name: 'address', defaultLabel: 'Address', defaultRequired: false, label: 'Address' },
  { name: 'city', defaultLabel: 'City', defaultRequired: false, label: 'City' },
  { name: 'state', defaultLabel: 'State', defaultRequired: false, label: 'State' },
  { name: 'zip', defaultLabel: 'Zip code', defaultRequired: false, label: 'Zip code' },
  { name: 'country', defaultLabel: 'Country', defaultRequired: false, label: 'Country' },
] as const

/**
 *  Creates the contact fields configuration for a Payload CMS collection.
 *  Each field can be customized with a label and whether it is required.
 */
export const createContactFieldsConfig = (): Field => {
  return {
    name: 'contactFields',
    type: 'blocks',
    admin: {
      description: 'Configure the fields to be included in the contact form.',
    },
    blocks: CONTACT_FIELD_DEFINITIONS.map((def) => ({
      slug: def.name,
      fields: [
        {
          name: 'label',
          type: 'text',
          admin: {
            placeholder: def.label,
          },
          defaultValue: def.defaultLabel,
        },
        {
          name: 'required',
          type: 'checkbox',
          defaultValue: def.defaultRequired,
        },
      ],
      labels: { plural: def.label, singular: def.label },
    })),
    defaultValue: [
      {
        blockType: 'email',
        label: 'Email',
        required: true,
      },
    ],
    filterOptions: ({ siblingData }) => {
      const allFieldNames = CONTACT_FIELD_DEFINITIONS.map((def) => def.name)
      const existingBlocks =
        (siblingData as { contactFields?: { blockType: string }[] })?.contactFields ?? []
      const usedFieldNames = new Set(existingBlocks.map((block) => block.blockType))

      return allFieldNames.filter((name) => !usedFieldNames.has(name))
    },
    label: 'Fields',
    labels: {
      plural: 'Fields',
      singular: 'Field',
    },
    validate: (value) => {
      if (!value || !Array.isArray(value) || value.length === 0) {
        return 'Email field is required'
      }
      const blockTypes = value.map((block: { blockType: string }) => block.blockType)
      if (!blockTypes.includes('email')) {
        return 'Email field is required'
      }
      const uniqueTypes = new Set(blockTypes)
      if (blockTypes.length !== uniqueTypes.size) {
        return 'Each contact field can only be added once'
      }
      return true
    },
  }
}
