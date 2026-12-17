'use client'
import type { DefaultCellComponentProps, TextFieldClient, TextFieldClientProps } from 'payload'

import { FieldDescription, FieldLabel, useField } from '@payloadcms/ui'
import React from 'react'

import type { StripeMode } from '../payments/stripe/client.js'

import { stripeDashboardUrl } from '../payments/stripe/dashboard.js'

type StripeLinkProps = {
  /**
   * Test or live, from the secret key, so links open the matching Dashboard.
   */
  mode: StripeMode
}

const StripeLink: React.FC<{ id: null | string | undefined; mode: StripeMode }> = ({
  id,
  mode,
}) =>
  id ? (
    <a href={stripeDashboardUrl(id, mode)} rel="noopener noreferrer" target="_blank">
      {id}
    </a>
  ) : (
    <span>—</span>
  )

/**
 * A read-only Stripe ID, shown as a link to it in the Stripe Dashboard.
 */
export const StripeLinkField: React.FC<StripeLinkProps & TextFieldClientProps> = ({
  field,
  mode,
  path,
}) => {
  const { value } = useField<string>({ path: path ?? field.name })

  return (
    <div className="field-type text read-only" style={{ flex: '1 1 auto' }}>
      <FieldLabel label={field.label ?? field.name} path={path} />
      <div className="field-type__wrap" style={{ overflowWrap: 'anywhere', padding: '8px 0' }}>
        <StripeLink id={value} mode={mode} />
      </div>
      {field.admin?.description ? (
        <FieldDescription description={field.admin.description} path={path ?? field.name} />
      ) : null}
    </div>
  )
}

export const StripeLinkCell: React.FC<DefaultCellComponentProps<TextFieldClient> & StripeLinkProps> = ({
  cellData,
  mode,
}) => <StripeLink id={cellData} mode={mode} />
