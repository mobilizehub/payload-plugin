import type { CollectionBeforeOperationHook, CollectionConfig, Field } from 'payload'

import type { MobilizehubPluginConfig, PaymentsConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { donationsEnabled } from '../../payments/config.js'
import { createDonationFollowUpHook } from '../../payments/hooks.js'
import { stripeMode } from '../../payments/stripe/client.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'

export const TRANSACTION_SOURCES = [
  { label: 'Stripe', value: 'stripe' },
  { label: 'Manual', value: 'manual' },
] as const

export const TRANSACTION_STATUSES = [
  { label: 'Succeeded', value: 'succeeded' },
  { label: 'Refunded', value: 'refunded' },
] as const

export const FREQUENCY_OPTIONS = [
  { label: 'One-off', value: 'one-off' },
  { label: 'Monthly', value: 'monthly' },
  { label: 'Yearly', value: 'yearly' },
] as const

const readOnly = { readOnly: true }

/**
 * A text field holding a Stripe ID, shown in the admin as a link to it in the
 * Stripe Dashboard.
 */
export const stripeIdField = (
  payments: PaymentsConfig,
  field: { name: string } & Partial<Omit<Extract<Field, { type: 'text' }>, 'type'>>,
): Field => {
  const mode = stripeMode(payments)

  return {
    index: true,
    ...field,
    type: 'text',
    admin: {
      ...readOnly,
      ...field.admin,
      components: {
        Cell: {
          clientProps: { mode },
          path: '@mobilizehub/payload-plugin/client#StripeLinkCell',
        },
        Field: {
          clientProps: { mode },
          path: '@mobilizehub/payload-plugin/client#StripeLinkField',
        },
      },
    },
  } as Field
}

/**
 * Amounts can't be shown without their currency. The admin list only fetches
 * the visible columns, so when an amount is selected, fetch its currency too.
 */
export const selectCurrencyWithAmount: CollectionBeforeOperationHook = ({ args, operation }) => {
  const select = (args as { select?: Record<string, unknown> }).select

  if (
    operation === 'read' &&
    select &&
    (select.amount === true || select.amountRefunded === true)
  ) {
    return { ...args, select: { ...select, currency: true } }
  }

  return args
}

/**
 * The ledger of money that arrived: one transaction per payment that went
 * through. Only the plugin writes transactions, with `overrideAccess`; staff
 * can read them.
 */
export const generateTransactionsCollection = (
  pluginConfig: { payments: PaymentsConfig } & MobilizehubPluginConfig,
): CollectionConfig => {
  const { payments } = pluginConfig
  const slugs = getCollectionSlugs(pluginConfig)
  const overrides = pluginConfig.transactionsOverrides

  // Amounts are stored in the currency's smallest unit (2500 is $25.00), so
  // the admin formats them with each currency's decimals.
  const currencyDecimals = Object.fromEntries(
    payments.currencies.map((currency) => [currency.code, currency.decimals]),
  )
  const amountComponents = {
    Cell: {
      clientProps: { currencies: currencyDecimals },
      path: '@mobilizehub/payload-plugin/client#TransactionAmountCell',
    },
    Field: {
      clientProps: { currencies: currencyDecimals },
      path: '@mobilizehub/payload-plugin/client#TransactionAmountField',
    },
  }

  const defaultFields: Field[] = [
    ...(donationsEnabled(pluginConfig)
      ? [
          {
            name: 'fundraiser',
            type: 'relationship',
            admin: { ...readOnly, position: 'sidebar' },
            index: true,
            relationTo: slugs.fundraisers,
          } satisfies Field,
        ]
      : []),
    {
      name: 'contact',
      type: 'relationship',
      admin: { ...readOnly, position: 'sidebar' },
      index: true,
      relationTo: slugs.contacts,
    },
    {
      name: 'status',
      type: 'select',
      admin: { ...readOnly, position: 'sidebar' },
      defaultValue: 'succeeded',
      index: true,
      options: TRANSACTION_STATUSES.map((option) => ({ ...option })),
      required: true,
    },
    {
      name: 'source',
      type: 'select',
      admin: { ...readOnly, position: 'sidebar' },
      defaultValue: 'stripe',
      options: TRANSACTION_SOURCES.map((option) => ({ ...option })),
      required: true,
    },
    {
      name: 'createdAt',
      type: 'date',
      admin: { ...readOnly, position: 'sidebar' },
      label: 'Created at',
    },
    {
      type: 'row',
      fields: [
        {
          name: 'amount',
          type: 'number',
          admin: { ...readOnly, components: amountComponents },
          min: 0,
          required: true,
        },
        {
          name: 'currency',
          type: 'text',
          admin: readOnly,
          required: true,
        },
        {
          name: 'frequency',
          type: 'select',
          admin: readOnly,
          defaultValue: 'one-off',
          options: FREQUENCY_OPTIONS.map((option) => ({ ...option })),
          required: true,
        },
      ],
    },
    {
      name: 'amountRefunded',
      type: 'number',
      admin: {
        ...readOnly,
        components: amountComponents,
        condition: (data) => Boolean(data?.amountRefunded),
      },
      label: 'Amount refunded',
      min: 0,
    },
    {
      type: 'collapsible',
      admin: { condition: (data) => data?.source === 'stripe' },
      fields: [
        stripeIdField(payments, {
          name: 'stripePaymentIntentId',
          label: 'PaymentIntent',
          unique: true,
        }),
        stripeIdField(payments, {
          name: 'stripeInvoiceId',
          label: 'Invoice',
          unique: true,
        }),
        stripeIdField(payments, {
          name: 'stripeSubscriptionId',
          label: 'Subscription',
        }),
      ],
      label: 'Stripe',
    },
    {
      name: 'data',
      type: 'json',
      admin: readOnly,
    },
    {
      name: 'activity',
      type: 'array',
      admin: {
        ...readOnly,
        initCollapsed: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'type', type: 'text', required: true },
            { name: 'timestamp', type: 'date', required: true },
          ],
        },
      ],
    },
  ]

  return {
    // Only the plugin writes these, so there's no user to record.
    authorship: false,
    // Payload 4 keeps version history by default; the ledger doesn't need it.
    versions: false,
    ...(overrides || {}),
    slug: slugs.transactions,
    access: {
      // Only the plugin writes transactions, from Stripe's webhooks.
      create: () => false,
      delete: () => false,
      read: authenticated,
      update: () => false,
      ...(overrides?.access || {}),
    },
    admin: {
      defaultColumns: ['id', 'contact', 'amount', 'status', 'source', 'createdAt'],
      ...(overrides?.admin || {}),
    },
    fields: overrides?.fields ? overrides.fields({ defaultFields }) : defaultFields,
    hooks: {
      ...(overrides?.hooks || {}),
      afterChange: [
        ...(donationsEnabled(pluginConfig) ? [createDonationFollowUpHook(pluginConfig)] : []),
        ...(overrides?.hooks?.afterChange || []),
      ],
      beforeOperation: [selectCurrencyWithAmount, ...(overrides?.hooks?.beforeOperation || [])],
    },
    labels: {
      plural: 'Transactions',
      singular: 'Transaction',
      ...overrides?.labels,
    },
  }
}
