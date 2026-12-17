'use client'

import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { RichText } from '@payloadcms/richtext-lexical/react'
import { useRouter } from 'next/navigation.js'
import { sendLetter, signPetition, submitForm } from 'payload-plugin/react'
import React, { useState } from 'react'

import { type ContactField, ContactFields, fullWidth } from './ContactFields.js'

export type ActionType = 'forms' | 'letters' | 'petitions'

type Props = {
  contactFields: ContactField[]
  id: number
  legend?: null | string
  letter?: { body: string; editable: boolean; subject: string }
  submitButtonLabel?: null | string
  type: ActionType
}

/**
 * Renders an action's contact fields and submits them with the plugin's
 * client helpers.
 */
export function ActionForm({ id, type, contactFields, legend, letter, submitButtonLabel }: Props) {
  const router = useRouter()
  const [data, setData] = useState<Record<string, unknown>>({})
  const [body, setBody] = useState(letter?.body ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [message, setMessage] = useState<unknown>(null)
  const [done, setDone] = useState(false)

  const setValue = (key: string, value: unknown) => setData((prev) => ({ ...prev, [key]: value }))

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)

    const opts = {
      onMessage: (msg: unknown) => {
        setMessage(msg)
        setDone(true)
      },
      onRedirect: (url: string) => router.push(url),
    }

    try {
      if (type === 'petitions') {
        await signPetition({ data, opts, petitionId: id })
      } else if (type === 'letters') {
        await sendLetter({ body, data, letterId: id, opts })
      } else {
        await submitForm({ data, formId: id, opts })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <p role="status">
        {message && typeof message === 'object' ? (
          <RichText data={message as SerializedEditorState} />
        ) : (
          (typeof message === 'string' && message) || 'Thank you!'
        )}
      </p>
    )
  }

  return (
    <form onSubmit={handleSubmit}>
      <fieldset style={{ display: 'grid', gap: 12 }}>
        {legend && <legend>{legend}</legend>}

        {letter && (
          <>
            <label>
              Subject
              <input readOnly style={fullWidth} value={letter.subject} />
            </label>
            <label>
              Letter
              <textarea
                onChange={(e) => setBody(e.target.value)}
                readOnly={!letter.editable}
                rows={8}
                style={fullWidth}
                value={body}
              />
            </label>
          </>
        )}

        <ContactFields data={data} fields={contactFields} setValue={setValue} />

        {error && <p role="alert" style={{ color: 'crimson' }}>{error}</p>}

        <div>
          <button disabled={submitting} type="submit">
            {submitting ? 'Sending…' : submitButtonLabel || 'Submit'}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
