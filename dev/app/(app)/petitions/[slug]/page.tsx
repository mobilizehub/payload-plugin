import React from 'react'

import { ActionPage } from '../../_components/ActionPage.js'

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <ActionPage params={params} type="petitions" />
}
