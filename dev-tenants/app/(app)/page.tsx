import config from '@payload-config'
import { getPayload } from 'payload'
import React from 'react'

import { Link } from '../../../dev/app/(app)/_components/Link.js'

export default async function HomePage() {
  const payload = await getPayload({ config })
  // Visitors can't read tenants; only their public name and slug are listed.
  const { docs: tenants } = await payload.find({
    collection: 'tenants',
    limit: 100,
    overrideAccess: true,
    select: { name: true, slug: true },
  })

  return (
    <>
      <h1>Organisations</h1>
      <ul>
        {tenants.map((tenant) => (
          <li key={tenant.id}>
            <Link href={`/${tenant.slug}`}>{tenant.name}</Link>
          </li>
        ))}
      </ul>
    </>
  )
}
