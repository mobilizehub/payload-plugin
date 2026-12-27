import type {
  CollectionBeforeChangeHook,
  CollectionBeforeValidateHook,
  CollectionConfig,
  Field,
  FieldAccess,
} from 'payload'

import { ValidationError } from 'payload'

import type { MobilizehubPluginConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { relationID } from '../../actions/definitions.js'
import { membershipSubmissionSlugs } from '../../memberships/config.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'

export const memberStatusOptions = [
  { label: 'Active', value: 'active' },
  { label: 'Lapsed', value: 'lapsed' },
  { label: 'Cancelled', value: 'cancelled' },
]

const sourceOptions = [
  { label: 'Action', value: 'action' },
  { label: 'Subscription', value: 'subscription' },
  { label: 'Manual', value: 'manual' },
]

// A subscription's membership follows its subscription, so staff can't change it.
const notSubscription: FieldAccess = ({ doc }) => doc?.source !== 'subscription'
const never = () => false

/**
 * Who holds which membership: one record per contact and membership, listed
 * under the contact's Memberships and the membership's Members. Taking an
 * action with a membership creates one. A monthly or yearly subscription's
 * member follows the subscription. Staff add manual ones.
 *
 * Kept out of the admin sidebar: it's reached from contacts and memberships.
 */
export const generateMembersCollection = (pluginConfig: MobilizehubPluginConfig): CollectionConfig => {
  const slugs = getCollectionSlugs(pluginConfig)
  const overrides = pluginConfig.membersOverrides

  /**
   * A contact holds each membership active at most once.
   */
  const activeOnce: CollectionBeforeValidateHook = async ({
    collection,
    data,
    originalDoc,
    req,
  }) => {
    const merged = { ...originalDoc, ...data }
    const contact = relationID(merged.contact)
    const membership = relationID(merged.membership)

    if (merged.status !== 'active' || !contact || !membership) {
      return data
    }

    const { totalDocs } = await req.payload.count({
      collection: slugs.members,
      overrideAccess: true,
      req,
      where: {
        and: [
          { contact: { equals: contact } },
          { membership: { equals: membership } },
          { status: { equals: 'active' } },
          ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
        ],
      },
    })

    if (totalDocs) {
      throw new ValidationError({
        collection: collection.slug,
        errors: [{ message: 'This contact already has this membership active', path: 'membership' }],
      })
    }

    return data
  }

  /**
   * Fills in the end date when a membership lapses or is cancelled without one.
   * Making it active again clears the old date, unless a new one is given.
   */
  const setEndsAt: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
    const { endsAt, status } = { ...originalDoc, ...data }

    if (status !== 'active') {
      return endsAt ? data : { ...data, endsAt: new Date().toISOString() }
    }

    const revived = originalDoc && originalDoc.status !== 'active'

    return revived && endsAt === originalDoc.endsAt ? { ...data, endsAt: null } : data
  }

  const defaultFields: Field[] = [
    {
      name: 'contact',
      type: 'relationship',
      access: { update: never },
      index: true,
      relationTo: slugs.contacts,
      required: true,
    },
    {
      name: 'membership',
      type: 'relationship',
      access: { update: notSubscription },
      index: true,
      relationTo: slugs.memberships,
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      access: { update: notSubscription },
      defaultValue: 'active',
      index: true,
      options: memberStatusOptions,
      required: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'startedAt',
          type: 'date',
          access: { update: notSubscription },
          defaultValue: () => new Date().toISOString(),
          label: 'Started',
        },
        {
          name: 'endsAt',
          type: 'date',
          access: { update: notSubscription },
          label: 'Ends',
        },
      ],
    },
    {
      name: 'source',
      type: 'select',
      access: { create: never, update: never },
      admin: { position: 'sidebar', readOnly: true },
      defaultValue: 'manual',
      options: sourceOptions,
      required: true,
    },
    {
      // The submission, or a donation's first transaction, that made the
      // contact a member. A subscription's first transaction holds its status.
      name: 'submission',
      type: 'relationship',
      access: { create: never, update: never },
      admin: { condition: (data) => Boolean(data?.submission), position: 'sidebar', readOnly: true },
      index: true,
      relationTo: membershipSubmissionSlugs(pluginConfig),
    },
  ]

  return {
    // Payload 4 keeps version history by default; overrides can turn it back on.
    versions: false,
    ...(overrides || {}),
    slug: slugs.members,
    access: {
      create: authenticated,
      // A subscription's membership ends when its subscription is cancelled in Stripe.
      delete: ({ req }) => (req.user ? { source: { not_equals: 'subscription' } } : false),
      read: authenticated,
      update: authenticated,
      ...(overrides?.access || {}),
    },
    admin: {
      defaultColumns: ['contact', 'membership', 'status', 'startedAt', 'endsAt', 'source'],
      group: false,
      ...(overrides?.admin || {}),
    },
    fields: overrides?.fields ? overrides.fields({ defaultFields }) : defaultFields,
    hooks: {
      ...(overrides?.hooks || {}),
      beforeChange: [setEndsAt, ...(overrides?.hooks?.beforeChange || [])],
      beforeValidate: [activeOnce, ...(overrides?.hooks?.beforeValidate || [])],
    },
    labels: {
      plural: 'Members',
      singular: 'Member',
      ...overrides?.labels,
    },
  }
}
