'use client'
import type { DefaultCellComponentProps, NumberFieldClient, NumberFieldClientProps } from 'payload'

import { TextInput, useField, useFormFields } from '@payloadcms/ui'
import React from 'react'

import { formatAmount, fromMinorUnits } from '../helpers/currency.js'

/**
 * Decimals per currency code, from `payments.currencies`.
 */
type CurrencyDecimals = Record<string, number>

/**
 * Formats an amount stored in the currency's smallest unit, so 1000 NZD
 * shows as "NZ$10.00", with the currency's decimals from the config.
 */
const formatMinorUnits = (
  amount: null | number | undefined,
  currency: null | string | undefined,
  currencies: CurrencyDecimals = {},
): string =>
  typeof amount === 'number' && currency
    ? formatAmount(fromMinorUnits(amount, currencies[currency] ?? 2), currency, 'en')
    : ''

type CurrencyProps = {
  currencies?: CurrencyDecimals
}

export const TransactionAmountCell: React.FC<
  CurrencyProps & DefaultCellComponentProps<NumberFieldClient>
> = ({ cellData, currencies, rowData }) => (
  <span>{formatMinorUnits(cellData, rowData?.currency as string, currencies)}</span>
)

/**
 * The amount, formatted in its currency, as a read-only field.
 */
export const TransactionAmountField: React.FC<CurrencyProps & NumberFieldClientProps> = ({
  currencies,
  field,
  path,
}) => {
  const fieldPath = path ?? field.name
  const { value } = useField<number>({ path: fieldPath })
  const currency = useFormFields(([fields]) => fields['currency']?.value) as string | undefined

  return (
    <TextInput
      label={field.label ?? field.name}
      path={fieldPath}
      readOnly
      required={field.required}
      value={formatMinorUnits(value, currency, currencies)}
    />
  )
}
