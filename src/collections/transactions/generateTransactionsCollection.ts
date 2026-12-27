import type { CollectionBeforeOperationHook, CollectionConfig, Field } from 'payload'

import type { MobilizehubPluginConfig, PaymentsConfig } from '../../types/index.js'

import { authenticated } from '../../access/authenticated.js'
import { membershipsEnabled } from '../../memberships/config.js'
import { donationsEnabled } from '../../payments/config.js'
import { frequencyOptions } from '../../payments/frequencies.js'
import { createPaymentFollowUpHook, createPaymentMembershipHook } from '../../payments/hooks.js'
import { stripeMode } from '../../payments/stripe/client.js'
import { getCollectionSlugs } from '../../utils/collection-slugs.js'

const sourceOptions = [
  { label: 'Stripe', value: 'stripe' },
  { label: 'Manual', value: 'manual' },
]

const statusOptions = [
  { label: 'Succeeded', value: 'succeeded' },
  { label: 'Refunded', value: 'refunded' },
]

const subscriptionStatusOptions = [
  { label: 'Active', value: 'active' },
  { label: 'Lapsed', value: 'lapsed' },
  { label: 'Cancelled', value: 'cancelled' },
]

const readOnly = { readOnly: true }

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
    {
      name: 'amount',
      type: 'number',
      admin: { ...readOnly, components: amountComponents },
      label: 'Amount',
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
      options: frequencyOptions,
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      admin: readOnly,
      defaultValue: 'succeeded',
      index: true,
      options: statusOptions,
      required: true,
    },
    {
      name: 'source',
      type: 'select',
      admin: readOnly,
      defaultValue: 'stripe',
      options: sourceOptions,
      required: true,
    },
    {
      name: 'contact',
      type: 'relationship',
      admin: readOnly,
      index: true,
      relationTo: slugs.contacts,
    },
    ...(donationsEnabled(pluginConfig)
      ? [
          {
            name: 'donation',
            type: 'relationship',
            admin: { ...readOnly, position: 'sidebar' },
            index: true,
            relationTo: slugs.donations,
          } satisfies Field,
        ]
      : []),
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
    // Stripe's IDs, for matching webhooks to transactions. Staff reach the
    // payment with View in Stripe instead.
    {
      name: 'stripePaymentIntentId',
      type: 'text',
      admin: { hidden: true },
      index: true,
      label: 'Stripe PaymentIntent',
      unique: true,
    },
    {
      name: 'stripeInvoiceId',
      type: 'text',
      admin: { hidden: true },
      index: true,
      label: 'Stripe invoice',
      unique: true,
    },
    {
      name: 'stripeSubscriptionId',
      type: 'text',
      admin: { hidden: true },
      index: true,
      label: 'Stripe subscription',
    },
    {
      name: 'subscriptionStatus',
      type: 'select',
      admin: { ...readOnly, condition: (data) => Boolean(data?.subscriptionStatus) },
      label: 'Subscription status',
      options: subscriptionStatusOptions,
    },
    {
      name: 'paidUntil',
      type: 'date',
      admin: { ...readOnly, condition: (data) => Boolean(data?.paidUntil) },
      label: 'Paid until',
    },
    {
      name: 'initialTransaction',
      type: 'relationship',
      admin: { ...readOnly, condition: (data) => Boolean(data?.initialTransaction) },
      index: true,
      label: 'First payment',
      relationTo: slugs.transactions,
    },
    {
      name: 'data',
      type: 'json',
      admin: { hidden: true },
    },
    {
      name: 'activity',
      type: 'array',
      admin: { hidden: true },
      fields: [
        { name: 'type', type: 'text', required: true },
        { name: 'timestamp', type: 'date', required: true },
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
      components: {
        edit: {
          beforeDocumentControls: [
            {
              clientProps: { mode: stripeMode(payments) },
              path: '@mobilizehub/payload-plugin/client#ViewInStripeButton',
            },
          ],
        },
      },
      defaultColumns: ['id', 'contact', 'amount', 'status', 'source', 'createdAt'],
      ...(overrides?.admin || {}),
    },
    fields: overrides?.fields ? overrides.fields({ defaultFields }) : defaultFields,
    hooks: {
      ...(overrides?.hooks || {}),
      afterChange: [
        ...(donationsEnabled(pluginConfig) ? [createPaymentFollowUpHook(pluginConfig)] : []),
        ...(donationsEnabled(pluginConfig) && membershipsEnabled(pluginConfig)
          ? [createPaymentMembershipHook(pluginConfig)]
          : []),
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
