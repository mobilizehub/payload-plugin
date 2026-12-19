import { RichText } from '@payloadcms/richtext-lexical/react'
import { notFound } from 'next/navigation.js'
import React from 'react'

import { DonateForm } from '../../../../../../dev/app/(app)/_components/DonateForm.js'
import { findTenant } from '../../../_lib/tenant.js'

/**
 * A fundraiser at `/<org>/fundraisers/<slug>`, looked up within the
 * organisation. Donations go to the one shared Stripe account and are recorded
 * against the fundraiser's organisation.
 */
export default async function FundraiserPage({
  params,
}: {
  params: Promise<{ org: string; slug: string }>
}) {
  const { slug, org } = await params
  const { payload, tenant } = await findTenant(org)

  const {
    docs: [fundraiser],
  } = await payload.find({
    collection: 'fundraisers',
    limit: 1,
    where: {
      and: [
        { tenant: { equals: tenant.id } },
        { slug: { equals: slug } },
        { status: { equals: 'published' } },
      ],
    },
  })

  if (!fundraiser) {
    notFound()
  }

  return (
    <>
      <h1>{fundraiser.headline || fundraiser.name}</h1>
      {fundraiser.content && <RichText data={fundraiser.content} />}

      <DonateForm
        confirmation={
          fundraiser.confirmationMessage ? (
            <RichText data={fundraiser.confirmationMessage} />
          ) : (
            <p>Thank you for your donation.</p>
          )
        }
        contactFields={fundraiser.contactFields ?? []}
        fundraiser={{
          id: fundraiser.id,
          allowCustomAmount: fundraiser.allowCustomAmount,
          amounts: fundraiser.amounts,
          confirmationType: fundraiser.confirmationType,
          currency: fundraiser.currency,
          currencyDecimals: fundraiser.currencyDecimals,
          defaultAmount: fundraiser.defaultAmount,
          defaultFrequency: fundraiser.defaultFrequency,
          frequencies: fundraiser.frequencies,
          minimumAmount: fundraiser.minimumAmount,
          url: fundraiser.url,
        }}
        legend={fundraiser.legend}
        submitButtonLabel={fundraiser.submitButtonLabel}
      />
    </>
  )
}
