import type { Field } from 'payload'

import type { MobilizehubPluginConfig, PaymentsConfig } from '../../types/index.js'

import { createActionCollection } from '../../actions/createActionCollection.js'
import { getActionDefinitions } from '../../actions/definitions.js'
import { hasValidPrecision } from '../../helpers/currency.js'
import { frequencyOptions } from '../../payments/frequencies.js'

type FundraiserData = Partial<{
  allowCustomAmount: boolean | null
  amounts: { amount?: null | number }[] | null
  currency: null | string
  frequencies: null | string[]
  minimumAmount: null | number
}>

/**
 * Checks an amount on a fundraiser against the page's currency and
 * minimum. Amounts on the page are in normal units (25 is $25).
 */
const checkAmount = (
  amount: null | number | undefined,
  data: FundraiserData | undefined,
  payments: PaymentsConfig,
): string | true => {
  if (typeof amount !== 'number') {
    return true
  }

  const currency = payments.currencies.find(({ code }) => code === data?.currency)

  if (currency && !hasValidPrecision(amount, currency.decimals)) {
    return currency.decimals === 0
      ? `${currency.code} amounts must be whole numbers`
      : `${currency.code} amounts can have at most ${currency.decimals} decimal places`
  }

  if (typeof data?.minimumAmount === 'number' && amount < data.minimumAmount) {
    return 'Must be at least the minimum amount'
  }

  return true
}

/**
 * The fields that set a fundraiser's currency and amounts.
 */
export const createFundraiserFields = (payments: PaymentsConfig): Field[] => [
  {
    name: 'currency',
    type: 'select',
    defaultValue: payments.defaultCurrency ?? payments.currencies[0]?.code,
    options: payments.currencies.map(({ code }) => code),
    required: true,
  },
  {
    // The currency's decimals from the plugin config, so the site's form
    // converts amounts the same way the server does.
    name: 'currencyDecimals',
    type: 'number',
    admin: { hidden: true },
    hooks: {
      afterRead: [
        ({ siblingData }) =>
          payments.currencies.find(({ code }) => code === siblingData?.currency)?.decimals,
      ],
    },
    virtual: true,
  },
  {
    name: 'amounts',
    type: 'array',
    fields: [
      {
        name: 'amount',
        type: 'number',
        min: 0,
        required: true,
        validate: (value: null | number | undefined, { data }: { data: FundraiserData }) =>
          checkAmount(value, data, payments),
      },
    ],
    label: 'Suggested amounts',
    labels: { plural: 'Amounts', singular: 'Amount' },
    validate: (value: unknown, { data }: { data: FundraiserData }) =>
      data?.allowCustomAmount === false && !(Array.isArray(value) && value.length)
        ? 'Add at least one amount, or allow a custom amount'
        : true,
  },
  {
    type: 'row',
    fields: [
      {
        name: 'defaultAmount',
        type: 'number',
        label: 'Default amount',
        min: 0,
        validate: (value: null | number | undefined, { data }: { data: FundraiserData }) => {
          if (
            typeof value === 'number' &&
            data?.allowCustomAmount === false &&
            !data.amounts?.some(({ amount }) => amount === value)
          ) {
            return 'Must be one of the suggested amounts, or allow a custom amount'
          }

          return checkAmount(value, data, payments)
        },
      },
      {
        name: 'minimumAmount',
        type: 'number',
        defaultValue: 1,
        label: 'Minimum amount',
        min: 0,
        validate: (value: null | number | undefined, { data }: { data: FundraiserData }) =>
          checkAmount(value, { ...data, minimumAmount: null }, payments),
      },
    ],
  },
  {
    name: 'allowCustomAmount',
    type: 'checkbox',
    defaultValue: true,
    label: 'Allow a custom amount',
  },
  {
    type: 'row',
    fields: [
      {
        name: 'frequencies',
        type: 'select',
        defaultValue: ['one-off'],
        hasMany: true,
        options: frequencyOptions,
        required: true,
      },
      {
        name: 'defaultFrequency',
        type: 'select',
        defaultValue: 'one-off',
        label: 'Default frequency',
        options: frequencyOptions,
        validate: (value: null | string | undefined, { data }: { data: FundraiserData }) =>
          !value || !data?.frequencies || data.frequencies.includes(value)
            ? true
            : 'Must be one of the frequencies',
      },
    ],
  },
  {
    // Created the first time someone gives monthly or yearly, so the Stripe
    // Dashboard groups the page's regular gifts.
    name: 'stripeProductId',
    type: 'text',
    access: { create: () => false, update: () => false },
    admin: {
      condition: (data) => Boolean(data?.stripeProductId),
      position: 'sidebar',
      readOnly: true,
    },
    label: 'Stripe product',
  },
]

export const generateFundraisersCollection = (
  pluginConfig: { payments: PaymentsConfig } & MobilizehubPluginConfig,
) =>
  createActionCollection({
    action: getActionDefinitions(pluginConfig).fundraisers,
    actionPhrase: 'donate',
    autoresponseRecipient: 'contact',
    contentFields: createFundraiserFields(pluginConfig.payments),
    overrides: pluginConfig.fundraisersOverrides,
    pluginConfig,
    submissionsField: 'donations',
    submissionsLabel: 'Donations',
    submitButtonLabel: 'Donate',
  })
