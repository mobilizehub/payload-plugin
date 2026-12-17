import config from '@payload-config'
import { notFound } from 'next/navigation.js'
import { getPayload } from 'payload'
import React from 'react'

import { Blocks } from '../_components/Blocks.js'

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const payload = await getPayload({ config })

  const { docs } = await payload.find({
    collection: 'pages',
    limit: 1,
    where: { slug: { equals: slug } },
  })

  if (!docs[0]) {
    notFound()
  }

  return <Blocks blocks={docs[0].blocks} />
}
