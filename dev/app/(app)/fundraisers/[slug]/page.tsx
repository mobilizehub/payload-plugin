import config from '@payload-config'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { notFound } from 'next/navigation.js'
import { getPayload } from 'payload'
import React from 'react'

import { DonateForm } from '../../_components/DonateForm.js'

/**
 * A fundraiser. Contacts pay here with the Payment Element; if their payment
 * method has to leave the page, Stripe returns them here with
 * `redirect_status`.
 */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const payload = await getPayload({ config })

  const { docs } = await payload.find({
    collection: 'fundraisers',
    limit: 1,
    where: { and: [{ slug: { equals: slug } }, { status: { equals: 'published' } }] },
  })

  const fundraiser = docs[0]

  if (!fundraiser) {
    notFound()
  }

  return (
    <>
      <h1>{fundraiser.headline || fundraiser.name}</h1>
      {fundraiser.content && <RichText data={fundraiser.content} />}

      <DonateForm
        allowCustomAmount={fundraiser.allowCustomAmount !== false}
        amounts={(fundraiser.amounts ?? []).map(({ amount }) => amount)}
        confirmation={
          fundraiser.confirmationMessage ? (
            <RichText data={fundraiser.confirmationMessage} />
          ) : (
            <p>Thank you for your donation.</p>
          )
        }
        contactFields={fundraiser.contactFields ?? []}
        currency={fundraiser.currency}
        defaultAmount={fundraiser.defaultAmount}
        id={fundraiser.id}
        legend={fundraiser.legend}
        minimumAmount={fundraiser.minimumAmount}
        submitButtonLabel={fundraiser.submitButtonLabel}
      />
    </>
  )
}
