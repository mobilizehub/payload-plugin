import type { Access, CollectionConfig, Field } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { createNameField } from '../../fields/name.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'

/**
 * Lets a logged-in user act on draft broadcasts only. Returning the constraint
 * unconditionally would let anyone act on a draft.
 */
const draftsOnly: Access = ({ req }) => (req.user ? { status: { equals: 'draft' } } : false)

export const generateBroadcastsCollection = (broadcastsConfig: MobilizehubPluginConfig) => {
  /**
   * Same layout as the plugin's content collections: `name` at the top of the
   * sidebar, followed by the status, who it's from and who it goes to. The
   * email itself fills the main area.
   */
  const defaultFields: Field[] = [
    {
      ...createNameField(),
      access: {
        update: ({ doc }) => doc?.status === 'draft',
      },
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'status',
      type: 'select',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      defaultValue: 'draft',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Scheduled', value: 'scheduled' },
        { label: 'Sending', value: 'sending' },
        { label: 'Sent', value: 'sent' },
        { label: 'Cancelled', value: 'cancelled' },
        { label: 'Failed', value: 'failed' },
      ],
    },
    {
      name: 'scheduledAt',
      type: 'date',
      admin: {
        condition: (data) => Boolean(data?.scheduledAt),
        date: { pickerAppearance: 'dayAndTime' },
        description: 'When the broadcast will start sending.',
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Scheduled at',
    },
    {
      name: 'sentAt',
      type: 'date',
      admin: {
        condition: (data) => Boolean(data?.sentAt),
        date: { pickerAppearance: 'dayAndTime' },
        description: 'When every email has been queued.',
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Sent at',
    },
    {
      name: 'fromName',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      defaultValue: ({ req }) => broadcastsConfig.email(req).defaultFromName || '',
      label: 'From name',
      required: true,
    },
    {
      name: 'fromAddress',
      type: 'text',
      admin: {
        description: 'The from address is set in the email configuration.',
        position: 'sidebar',
        readOnly: true,
      },
      defaultValue: ({ req }) => broadcastsConfig.email(req).defaultFromAddress || '',
      label: 'From address',
      required: true,
    },
    {
      name: 'replyTo',
      type: 'text',
      admin: {
        position: 'sidebar',
      },
      label: 'Reply to',
    },
    {
      name: 'to',
      type: 'radio',
      admin: {
        description: 'Choose how to segment the recipients of this broadcast.',
        layout: 'horizontal',
        position: 'sidebar',
      },
      defaultValue: 'all',
      options: [
        {
          label: 'All',
          value: 'all',
        },
        {
          label: 'By tags',
          value: 'tags',
        },
      ],
    },
    {
      name: 'tags',
      type: 'relationship',
      admin: {
        condition: (_, siblingData) => siblingData?.to === 'tags',
        description:
          'Select one or more tags to send this broadcast to contacts with any of the selected tags who have opted in to receive emails.',
        position: 'sidebar',
      },
      hasMany: true,
      minRows: 1,
      relationTo: getCollectionSlugs(broadcastsConfig).tags,
    },
    {
      type: 'tabs',
      tabs: [
        {
          fields: [
            {
              name: 'subject',
              type: 'text',
              required: true,
            },
            {
              name: 'previewText',
              type: 'text',
              label: 'Preview text',
            },
            {
              name: 'content',
              type: 'richText',
              label: 'Content',
            },
          ],
          label: 'Content',
        },
        {
          fields: [
            {
              name: 'preview',
              type: 'ui',
              admin: {
                components: {
                  Field: '@mobilizehub/payload-plugin/client#BroadcastPreview',
                },
              },
            },
          ],
          label: 'Preview',
        },
        {
          admin: {
            condition: (_, siblingData) =>
              !['draft', 'scheduled'].includes(siblingData?.status as string),
          },
          fields: [
            {
              name: 'metricsTable',
              type: 'ui',
              admin: {
                components: {
                  Field: {
                    path: '@mobilizehub/payload-plugin/rsc#MetricsCards',
                    serverProps: {
                      broadcastsSlug: getCollectionSlugs(broadcastsConfig).broadcasts,
                      emailsSlug: getCollectionSlugs(broadcastsConfig).emails,
                    },
                  },
                },
              },
            },
            {
              name: 'emails',
              type: 'join',
              collection: getCollectionSlugs(broadcastsConfig).emails,
              on: 'broadcast',
            },
          ],
          label: 'Metrics',
        },
      ],
    },
    {
      name: 'meta',
      type: 'group',
      admin: {
        hidden: true,
      },
      fields: [
        {
          name: 'contactsCount',
          type: 'number',
          defaultValue: 0,
        },
        {
          name: 'processedCount',
          type: 'number',
          defaultValue: 0,
        },
        {
          // text, so it holds a numeric or UUID contact ID
          name: 'lastProcessedContactId',
          type: 'text',
          admin: {
            description: 'Used for cursor-based pagination during batch processing',
          },
        },
      ],
    },
  ]

  const config: CollectionConfig = {
    // Payload 4 keeps version history by default; these records don't need it.
    versions: false,
    ...(broadcastsConfig.broadcastsOverrides || {}),
    slug: getCollectionSlugs(broadcastsConfig).broadcasts,
    access: {
      // Only drafts can be deleted: once a broadcast is scheduled or sending,
      // its emails point back to it.
      delete: draftsOnly,
      read: authenticated,
      update: draftsOnly,
      ...(broadcastsConfig.broadcastsOverrides?.access || {}),
    },
    admin: {
      components: {
        edit: {
          beforeDocumentControls: [
            {
              clientProps: {
                buttonLabel: 'Send',
              },
              path: '@mobilizehub/payload-plugin/client#SendBroadcastModal',
            },
            {
              clientProps: {
                buttonLabel: 'Test',
              },
              path: '@mobilizehub/payload-plugin/client#SendTestBroadcastDrawer',
            },
            '@mobilizehub/payload-plugin/client#CancelBroadcastButton',
          ],
        },
      },
      defaultColumns: ['name', 'subject', 'status', 'scheduledAt', 'sentAt'],
      hidden: broadcastsConfig.broadcastsOverrides?.admin?.hidden ?? false,
      useAsTitle: broadcastsConfig.broadcastsOverrides?.admin?.useAsTitle || 'name',
      ...(broadcastsConfig.broadcastsOverrides?.admin || {}),
    },
    fields: broadcastsConfig.broadcastsOverrides?.fields
      ? broadcastsConfig.broadcastsOverrides.fields({ defaultFields })
      : defaultFields,
    hooks: {
      ...(broadcastsConfig.broadcastsOverrides?.hooks || {}),
      beforeChange: [
        ...(broadcastsConfig.broadcastsOverrides?.hooks?.beforeChange || []),
        ({ data, operation }) => {
          // A new broadcast, including a duplicate, starts as a fresh draft.
          if (operation === 'create') {
            return {
              ...data,
              meta: { contactsCount: 0, lastProcessedContactId: null, processedCount: 0 },
              scheduledAt: null,
              sentAt: null,
              status: 'draft',
            }
          }
          return data
        },
      ],
    },
  }

  return config
}
