import config from '@payload-config'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { notFound } from 'next/navigation.js'
import { getPayload } from 'payload'
import React from 'react'

import { ActionForm, type ActionType } from './ActionForm.js'

/**
 * Shared page for a petition, letter or form, looked up by slug.
 */
export async function ActionPage({
  type,
  params,
}: {
  params: Promise<{ slug: string }>
  type: ActionType
}) {
  const { slug } = await params
  const payload = await getPayload({ config })

  const { docs } = await payload.find({
    collection: type,
    limit: 1,
    where: { slug: { equals: slug } },
  })

  const doc = docs[0]

  if (!doc) {
    notFound()
  }

  const target = 'target' in doc ? doc.target : undefined
  const ask = 'ask' in doc ? doc.ask : undefined
  const goal = 'goal' in doc ? doc.goal : undefined

  return (
    <>
      <h1>{doc.headline || doc.name}</h1>
      {doc.content && <RichText data={doc.content} />}
      {target && (
        <p>
          <strong>To:</strong> {target}
        </p>
      )}
      {ask && (
        <p>
          <strong>We’re asking:</strong> {ask}
        </p>
      )}
      {goal ? (
        <p>
          <strong>Goal:</strong> {goal.toLocaleString()}
        </p>
      ) : null}
      <ActionForm
        contactFields={doc.contactFields ?? []}
        id={doc.id}
        legend={doc.legend}
        letter={
          type === 'letters' && 'body' in doc
            ? { body: doc.body ?? '', editable: Boolean(doc.editable), subject: doc.subject ?? '' }
            : undefined
        }
        submitButtonLabel={doc.submitButtonLabel}
        type={type}
      />
    </>
  )
}
