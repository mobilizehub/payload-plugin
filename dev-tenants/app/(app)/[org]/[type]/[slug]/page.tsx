import { RichText } from '@payloadcms/richtext-lexical/react'
import { notFound } from 'next/navigation.js'
import React from 'react'

import { ActionForm, type ActionType } from '../../../../../../dev/app/(app)/_components/ActionForm.js'
import { findTenant } from '../../../_lib/tenant.js'

const actionTypes: readonly ActionType[] = ['forms', 'letters', 'petitions']

/**
 * A petition, letter or form at `/<org>/<type>/<slug>`, looked up within the
 * organisation.
 */
export default async function ActionPage({
  params,
}: {
  params: Promise<{ org: string; slug: string; type: string }>
}) {
  const { slug, type, org } = await params

  if (!actionTypes.includes(type as ActionType)) {
    notFound()
  }

  const { payload, tenant } = await findTenant(org)

  const {
    docs: [doc],
  } = await payload.find({
    collection: type as ActionType,
    limit: 1,
    where: { and: [{ tenant: { equals: tenant.id } }, { slug: { equals: slug } }] },
  })

  if (!doc) {
    notFound()
  }

  const target = 'target' in doc ? doc.target : undefined

  return (
    <>
      <h1>{doc.headline || doc.name}</h1>
      {doc.content && <RichText data={doc.content} />}
      {target && (
        <p>
          <strong>To:</strong> {target}
        </p>
      )}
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
        type={type as ActionType}
      />
    </>
  )
}
