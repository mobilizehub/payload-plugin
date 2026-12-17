'use client'
import type { DefaultCellComponentProps, NumberFieldClient, NumberFieldClientProps } from 'payload'

import { FieldLabel, useField, useFormFields } from '@payloadcms/ui'
import React from 'react'

import { formatAmount, fromMinorUnits } from '../helpers/currency.js'

/**
 * Decimals per currency code, from `donations.currencies`.
 */
type CurrencyDecimals = Record<string, number>

/**
 * Formats an amount stored in the currency's smallest unit, so 1000 NZD
 * shows as "$10.00". Uses the configured decimals, falling back to the
 * currency's ISO default for codes no longer in the config.
 */
const formatMinorUnits = (
  amount: null | number | undefined,
  currency: null | string | undefined,
  currencies: CurrencyDecimals = {},
): string => {
  if (typeof amount !== 'number') {
    return '—'
  }
  if (!currency) {
    return String(amount)
  }

  try {
    const decimals =
      currencies[currency] ??
      new Intl.NumberFormat(undefined, { currency, style: 'currency' }).resolvedOptions()
        .maximumFractionDigits ??
      2

    return formatAmount(fromMinorUnits(amount, decimals), currency)
  } catch {
    // An invalid currency code: show the raw value rather than break the view.
    return String(amount)
  }
}

type CurrencyProps = {
  currencies?: CurrencyDecimals
}

export const TransactionAmountCell: React.FC<
  CurrencyProps & DefaultCellComponentProps<NumberFieldClient>
> = ({ cellData, currencies, rowData }) => {
  return <span>{formatMinorUnits(cellData, rowData?.currency as string, currencies)}</span>
}

export const TransactionAmountField: React.FC<CurrencyProps & NumberFieldClientProps> = ({
  currencies,
  field,
  path,
}) => {
  const { value } = useField<number>({ path: path ?? field.name })
  const currency = useFormFields(([fields]) => fields['currency']?.value) as string | undefined
  const id = `field-${(path ?? field.name).replace(/\./g, '__')}`
  const label = typeof field.label === 'string' ? field.label : field.name

  return (
    <div className="field-type number read-only" style={{ flex: '1 1 auto' }}>
      <FieldLabel htmlFor={id} label={field.label} path={path} />
      <div className="field-type__wrap">
        <input
          aria-label={label}
          disabled
          id={id}
          readOnly
          value={formatMinorUnits(value, currency, currencies)}
        />
      </div>
    </div>
  )
}
