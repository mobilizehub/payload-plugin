import config from '@payload-config'
import { notFound } from 'next/navigation.js'
import { getPayload } from 'payload'

/**
 * The organisation at `/<org>/…`, or a 404. Everything on its pages is then
 * looked up within it, so two organisations can use the same slugs.
 *
 * The multi-tenant plugin limits the tenants collection to its members, so
 * visitors can't read it; the lookup skips access and returns only the public
 * name and slug.
 */
export async function findTenant(slug: string) {
  const payload = await getPayload({ config })

  const {
    docs: [tenant],
  } = await payload.find({
    collection: 'tenants',
    limit: 1,
    overrideAccess: true,
    select: { name: true, slug: true },
    where: { slug: { equals: slug } },
  })

  if (!tenant) {
    notFound()
  }

  return { payload, tenant }
}
