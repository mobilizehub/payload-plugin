import type { CollectionConfig, Field } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'
import { syncStatusFromActivityBeforeChangeHook } from './hooks/sync-status-from-activity.js'

export const generateEmailsCollection = (emailsConfig: MobilizehubPluginConfig) => {
  const defaultFields: Field[] = [
    {
      name: 'providerId',
      type: 'text',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      label: 'Provider ID',
    },
    {
      name: 'idempotencyKey',
      type: 'text',
      admin: {
        hidden: true,
        readOnly: true,
      },
      unique: true,
    },
    {
      name: 'unsubscribeTokenId',
      type: 'text',
      admin: {
        hidden: true,
        readOnly: true,
      },
    },
    {
      name: 'status',
      type: 'select',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      defaultValue: 'queued',
      options: [
        {
          label: 'Queued',
          value: 'queued',
        },
        {
          label: 'Failed',
          value: 'failed',
        },
        {
          label: 'Sent',
          value: 'sent',
        },
        {
          label: 'Delivered',
          value: 'delivered',
        },
        {
          label: 'Bounced',
          value: 'bounced',
        },
        {
          label: 'Unsubscribed',
          value: 'unsubscribed',
        },
        {
          label: 'Complained',
          value: 'complained',
        },
      ],
      required: true,
    },
    {
      name: 'broadcast',
      type: 'relationship',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      relationTo: getCollectionSlugs(emailsConfig).broadcasts,
    },
    ...(emailsConfig.letters === false
      ? []
      : [
          {
            name: 'letterSubmission',
            type: 'relationship',
            admin: {
              position: 'sidebar',
              readOnly: true,
            },
            label: 'Letter submission',
            relationTo: getCollectionSlugs(emailsConfig).letterSubmissions,
          } satisfies Field,
        ]),
    {
      name: 'contact',
      type: 'relationship',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
      relationTo: getCollectionSlugs(emailsConfig).contacts,
    },

    {
      name: 'activityField',
      type: 'ui',
      admin: {
        components: {
          Field: '@mobilizehub/payload-plugin/rsc#EmailActivityField',
        },
        position: 'sidebar',
      },
    },
    {
      name: 'from',
      type: 'text',
      admin: {
        readOnly: true,
      },
      required: true,
    },
    {
      name: 'replyTo',
      type: 'text',
      admin: {
        readOnly: true,
      },
      label: 'Reply to',
    },
    {
      name: 'activity',
      type: 'array',
      admin: {
        hidden: true,
        readOnly: true,
      },
      fields: [
        {
          name: 'type',
          type: 'select',
          options: [
            { label: 'Sent', value: 'sent' },
            { label: 'Delivered', value: 'delivered' },
            { label: 'Opened', value: 'opened' },
            { label: 'Clicked', value: 'clicked' },
            { label: 'Bounced', value: 'bounced' },
            { label: 'Unsubscribed', value: 'unsubscribed' },
            { label: 'Complained', value: 'complained' },
            { label: 'Failed', value: 'failed' },
          ],
          required: true,
        },
        {
          name: 'timestamp',
          type: 'date',
          required: true,
        },
      ],
      label: '',
    },
    {
      name: 'subject',
      type: 'text',
      admin: {
        readOnly: true,
      },
      required: true,
    },
    {
      name: 'to',
      type: 'text',
      admin: {
        readOnly: true,
      },
      required: true,
    },
    {
      name: 'html',
      type: 'text',
      admin: {
        hidden: true,
        readOnly: true,
      },
      required: true,
    },
    {
      name: 'emailPreview',
      type: 'ui',
      admin: {
        components: {
          Field: '@mobilizehub/payload-plugin/client#EmailPreviewField',
        },
      },
    },
  ]

  const config: CollectionConfig = {
    // Only the plugin writes these, so there's no user to record.
    authorship: false,
    // Payload 4 keeps version history by default; these records don't need it.
    versions: false,
    ...(emailsConfig.emailsOverrides || {}),
    slug: getCollectionSlugs(emailsConfig).emails,
    access: {
      create: () => false,
      delete: () => false,
      read: authenticated,
      update: () => false,
      ...(emailsConfig.emailsOverrides?.access || {}),
    },
    admin: {
      ...(emailsConfig.emailsOverrides?.admin || {}),
      hidden: emailsConfig.emailsOverrides?.admin?.hidden ?? false,
      useAsTitle: emailsConfig.emailsOverrides?.admin?.useAsTitle || 'to',
    },
    fields: emailsConfig.emailsOverrides?.fields
      ? emailsConfig.emailsOverrides.fields({ defaultFields })
      : defaultFields,
    hooks: {
      ...(emailsConfig.emailsOverrides?.hooks || {}),
      beforeChange: [
        syncStatusFromActivityBeforeChangeHook,
        ...(emailsConfig.emailsOverrides?.hooks?.beforeChange || []),
      ],
    },
    // Two workers racing on the same job collapse at insert time, rather than
    // relying on the provider to notice the duplicate.
    indexes: [
      {
        fields: ['broadcast', 'contact'],
        unique: true,
      },
      ...(emailsConfig.emailsOverrides?.indexes || []),
    ],
  }

  return config
}
