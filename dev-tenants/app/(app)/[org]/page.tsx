import { RichText } from '@payloadcms/richtext-lexical/react'
import React from 'react'

import { Link } from '../../../../dev/app/(app)/_components/Link.js'
import { findTenant } from '../_lib/tenant.js'

const actionCollections = [
  { slug: 'petitions', label: 'Petitions' },
  { slug: 'letters', label: 'Letters' },
  { slug: 'forms', label: 'Forms' },
  { slug: 'fundraisers', label: 'Fundraisers' },
] as const

/**
 * An organisation's home page, and everything it has published.
 */
export default async function OrgPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params
  const { payload, tenant } = await findTenant(org)
  const inTenant = { tenant: { equals: tenant.id } }

  const [home, ...actions] = await Promise.all([
    payload.find({
      collection: 'pages',
      limit: 1,
      where: { and: [inTenant, { slug: { equals: 'home' } }] },
    }),
    ...actionCollections.map(({ slug }) =>
      payload.find({ collection: slug, limit: 20, where: inTenant }),
    ),
  ])

  const body = home.docs[0]?.body

  return (
    <>
      <h1>{tenant.name}</h1>
      {body && <RichText data={body} />}
      {actionCollections.map(({ slug, label }, i) =>
        actions[i].docs.length ? (
          <section key={slug}>
            <h2>{label}</h2>
            <ul>
              {actions[i].docs.map((doc) => (
                <li key={doc.id}>
                  <Link href={`/${tenant.slug}/${slug}/${doc.slug}`}>{doc.headline || doc.name}</Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </>
  )
}
