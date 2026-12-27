import config from '@payload-config'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { notFound } from 'next/navigation.js'
import { getPayload } from 'payload'
import React from 'react'

import { DonateForm } from '../../_components/DonateForm.js'

/**
 * A donation. Contacts pay here with the Payment Element; if their payment
 * method has to leave the page, Stripe returns them here with
 * `redirect_status`.
 */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const payload = await getPayload({ config })

  const { docs } = await payload.find({
    collection: 'donations',
    limit: 1,
    where: { and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }] },
  })

  const donation = docs[0]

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
