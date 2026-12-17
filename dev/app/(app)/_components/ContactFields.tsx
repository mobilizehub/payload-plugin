import React from 'react'

import type { Form } from '../../../payload-types.js'

export type ContactField = NonNullable<Form['contactFields']>[number]

const checkboxFields = new Set(['emailOptIn', 'mobileOptIn'])

export const fullWidth: React.CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
}

/**
 * Renders an action's contact fields, keyed by `blockType` (the key the
 * submission endpoints read).
 */
export function ContactFields({
  data,
  fields,
  setValue,
}: {
  data: Record<string, unknown>
  fields: ContactField[]
  setValue: (key: string, value: unknown) => void
}) {
  return (
    <>
      {fields.map((field) => {
        const key = field.blockType
        const label = field.label || key

        if (checkboxFields.has(key)) {
          return (
            <label key={field.id ?? key}>
              <input
                checked={Boolean(data[key])}
                onChange={(e) => setValue(key, e.target.checked)}
                type="checkbox"
              />{' '}
              {label}
            </label>
          )
        }

        return (
          <label key={field.id ?? key}>
            {label}
            {field.required && ' *'}
            <input
              name={key}
              onChange={(e) => setValue(key, e.target.value)}
              required={Boolean(field.required)}
              style={fullWidth}
              type={key === 'email' ? 'email' : key === 'mobileNumber' ? 'tel' : 'text'}
              value={(data[key] as string) ?? ''}
            />
          </label>
        )
      })}
    </>
  )
}
