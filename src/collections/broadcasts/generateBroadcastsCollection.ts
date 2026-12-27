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
   * sidebar, followed by the status and dates. The email is in the Content tab,
   * and who it's from and who it goes to are in the Settings tab.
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
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Sent at',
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
              name: 'fromName',
              type: 'text',
              defaultValue: ({ req }) => broadcastsConfig.email(req).defaultFromName || '',
              label: 'From name',
              required: true,
            },
            {
              name: 'fromAddress',
              type: 'text',
              admin: {
                readOnly: true,
              },
              defaultValue: ({ req }) => broadcastsConfig.email(req).defaultFromAddress || '',
              label: 'From address',
              required: true,
            },
            {
              name: 'replyTo',
              type: 'text',
              label: 'Reply to',
            },
            {
              name: 'to',
              type: 'radio',
              admin: {
                layout: 'horizontal',
              },
              defaultValue: 'all',
              label: 'Recipients',
              options: [
                {
                  label: 'All opted-in contacts',
                  value: 'all',
                },
                {
                  label: 'Opted-in contacts by tag',
                  value: 'tags',
                },
              ],
            },
            {
              name: 'tags',
              type: 'relationship',
              admin: {
                condition: (_, siblingData) => siblingData?.to === 'tags',
              },
              hasMany: true,
              label: 'With any of these tags',
              minRows: 1,
              relationTo: getCollectionSlugs(broadcastsConfig).tags,
            },
          ],
          label: 'Settings',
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
