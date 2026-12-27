import { RichText } from '@payloadcms/richtext-lexical/react'
import { notFound } from 'next/navigation.js'
import React from 'react'

import { DonateForm } from '../../../../../../dev/app/(app)/_components/DonateForm.js'
import { findTenant } from '../../../_lib/tenant.js'

/**
 * A donation at `/<org>/donations/<slug>`, looked up within the
 * organisation. Payments go to the one shared Stripe account and are recorded
 * against the donation's organisation.
 */
export default async function DonationPage({
  params,
}: {
  params: Promise<{ org: string; slug: string }>
}) {
  const { slug, org } = await params
  const { payload, tenant } = await findTenant(org)

  const {
    docs: [donation],
  } = await payload.find({
    collection: 'donations',
    limit: 1,
    where: {
      and: [
        { tenant: { equals: tenant.id } },
        { slug: { equals: slug } },
        { status: { equals: 'published' } },
      ],
    },
  })

  if (!donation) {
    notFound()
  }

  return (
    <>
      <h1>{donation.headline || donation.name}</h1>
      {donation.content && <RichText data={donation.content} />}

      <DonateForm
        confirmation={
          donation.confirmationMessage ? (
            <RichText data={donation.confirmationMessage} />
          ) : (
            <p>Thank you for your donation.</p>
          )
        }
        contactFields={donation.contactFields ?? []}
        donation={{
          id: donation.id,
          allowCustomAmount: donation.allowCustomAmount,
          amounts: donation.amounts,
          confirmationType: donation.confirmationType,
          currency: donation.currency,
          currencyDecimals: donation.currencyDecimals,
          defaultAmount: donation.defaultAmount,
          defaultFrequency: donation.defaultFrequency,
          frequencies: donation.frequencies,
          minimumAmount: donation.minimumAmount,
          url: donation.url,
        }}
        legend={donation.legend}
        submitButtonLabel={donation.submitButtonLabel}
      />
    </>
  )
}
