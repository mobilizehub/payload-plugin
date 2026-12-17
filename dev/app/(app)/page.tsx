import config from '@payload-config'
import { getPayload } from 'payload'
import React from 'react'

import { Blocks } from './_components/Blocks.js'
import { Link } from './_components/Link.js'

const actionCollections = [
  { slug: 'petitions', label: 'Petitions' },
  { slug: 'letters', label: 'Letters' },
  { slug: 'forms', label: 'Forms' },
  { slug: 'fundraisers', label: 'Fundraisers' },
] as const

export default async function HomePage() {
  const payload = await getPayload({ config })

  const [home, ...actions] = await Promise.all([
    payload.find({ collection: 'pages', limit: 1, where: { slug: { equals: 'home' } } }),
    ...actionCollections.map(({ slug }) => payload.find({ collection: slug, limit: 20 })),
  ])

  return (
    <>
      <Blocks blocks={home.docs[0]?.blocks} />
      {actionCollections.map(({ slug, label }, i) => (
        <section key={slug}>
          <h2>{label}</h2>
          <ul>
            {actions[i].docs.map((doc) => (
              <li key={doc.id}>
                <Link href={`/${slug}/${doc.slug}`}>{doc.headline || doc.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}
