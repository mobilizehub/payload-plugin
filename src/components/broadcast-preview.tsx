'use client'

import { useFormFields } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

import { usePluginApi } from './use-plugin-api.js'

const DEBOUNCE_MS = 600

/**
 * Renders the broadcast with the site's email template as it's edited,
 * including unsaved changes.
 */
export const BroadcastPreview: React.FC = () => {
  const post = usePluginApi()

  const content = useFormFields(([fields]) => fields.content?.value)
  const subject = useFormFields(([fields]) => fields.subject?.value)
  const previewText = useFormFields(([fields]) => fields.previewText?.value)
  const fromName = useFormFields(([fields]) => fields.fromName?.value)
  const fromAddress = useFormFields(([fields]) => fields.fromAddress?.value)

  const [html, setHtml] = useState<null | string>(null)
  const [error, setError] = useState<null | string>(null)

  useEffect(() => {
    const controller = new AbortController()

    const timer = setTimeout(() => {
      post<{ html: string }>(
        '/broadcast-preview',
        { content, fromAddress, fromName, previewText, subject },
        controller.signal,
      )
        .then((result) => {
          if (result.ok) {
            setHtml(result.data.html)
            setError(null)
          } else {
            setError(result.error)
          }
        })
        .catch(() => {})
    }, DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [content, fromAddress, fromName, post, previewText, subject])

  return (
    <div className="field-type" style={{ flex: '1 1 auto' }}>
      {error && (
        <p style={{ color: 'var(--color-text-danger)', marginBottom: 'var(--spacer-2)' }}>
          {error}
        </p>
      )}
      {html === null ? (
        <p style={{ color: 'var(--color-text-secondary)' }}>Rendering preview…</p>
      ) : (
        <iframe
          sandbox=""
          srcDoc={html}
          style={{
            background: '#fff',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-small)',
            display: 'block',
            height: '80vh',
            width: '100%',
          }}
          title="Broadcast preview"
        />
      )}
    </div>
  )
}
