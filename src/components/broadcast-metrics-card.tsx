import type { CollectionSlug, Payload, Where } from 'payload'

import React from 'react'

import { BroadcastAutoRefresh } from './broadcast-auto-refresh.js'

function percent(value: number, total: number): string {
  return `${total > 0 ? Math.round((value / total) * 1000) / 10 : 0}%`
}

type Stat = {
  name: string
  rate?: string
  value: number
}

export const MetricsCards = async ({
  broadcastsSlug,
  data,
  emailsSlug,
  payload,
}: {
  /** Set by the broadcasts collection's field config, so renamed collections are queried. */
  broadcastsSlug: CollectionSlug
  data: { id: number | string }
  emailsSlug: CollectionSlug
  payload: Payload
}) => {
  const broadcastId = data.id

  if (!broadcastId) {
    return null
  }

  const broadcast = (await payload.findByID({
    id: broadcastId,
    collection: broadcastsSlug,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })) as {
    meta?: { contactsCount?: null | number; processedCount?: null | number }
    status?: string
  } | null

  if (!broadcast) {
    return null
  }

  const contacts = broadcast.meta?.contactsCount ?? 0
  const processed = broadcast.meta?.processedCount ?? 0
  const status = broadcast.status

  const count = async (where: Where) => {
    const { totalDocs } = await payload.count({
      collection: emailsSlug,
      overrideAccess: true,
      where: { and: [{ broadcast: { equals: broadcastId } }, where] },
    })
    return totalDocs
  }

  // Counted from each email's activity, so an email that was delivered and
  // later unsubscribed still counts as delivered.
  const hadActivity = (type: string) => count({ 'activity.type': { equals: type } })

  const [queued, failed, sent, delivered, opened, clicked, bounced, complained, unsubscribed] =
    await Promise.all([
      count({ status: { equals: 'queued' } }),
      count({ status: { equals: 'failed' } }),
      count({ status: { not_in: ['queued', 'failed'] } }),
      hadActivity('delivered'),
      hadActivity('opened'),
      hadActivity('clicked'),
      hadActivity('bounced'),
      hadActivity('complained'),
      hadActivity('unsubscribed'),
    ])

  const stats: Stat[] = [
    { name: 'Sent', value: sent },
    { name: 'Delivered', rate: percent(delivered, sent), value: delivered },
    { name: 'Opened', rate: percent(opened, delivered || sent), value: opened },
    { name: 'Clicked', rate: percent(clicked, delivered || sent), value: clicked },
    { name: 'Bounced', rate: percent(bounced, sent), value: bounced },
    { name: 'Unsubscribed', rate: percent(unsubscribed, sent), value: unsubscribed },
    { name: 'Complained', rate: percent(complained, sent), value: complained },
    { name: 'Failed', rate: percent(failed, sent + failed), value: failed },
  ]

  const sending = status === 'sending'
  // The share of the audience whose email has been handed to the provider.
  const done = sent + failed
  const progress = contacts > 0 ? Math.min(100, Math.round((done / contacts) * 100)) : 100

  return (
    <div style={{ marginBottom: 'var(--spacer-4)' }}>
      {(sending || queued > 0) && <BroadcastAutoRefresh />}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--spacer-2)',
          marginBottom: 'var(--spacer-4)',
        }}
      >
        <p style={{ color: 'var(--color-text)', margin: 0 }}>
          {status === 'cancelled'
            ? `Cancelled after sending ${done.toLocaleString()} of ${contacts.toLocaleString()} emails`
            : `${done.toLocaleString()} of ${contacts.toLocaleString()} emails sent`}
          {sending && processed < contacts
            ? ` · ${processed.toLocaleString()} queued so far`
            : queued > 0
              ? ` · ${queued.toLocaleString()} waiting to send`
              : ''}
        </p>
        <div
          aria-label="Sending progress"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={progress}
          role="progressbar"
          style={{
            background: 'var(--color-border)',
            borderRadius: 'var(--radius-small)',
            height: 'var(--spacer-2)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              background: 'var(--color-text)',
              height: '100%',
              transition: 'width 0.3s ease',
              width: `${progress}%`,
            }}
          />
        </div>
      </div>

      <div
        className="metrics-grid"
        style={{
          display: 'grid',
          gap: 'var(--spacer-4)',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        }}
      >
        {stats.map((stat) => (
          <div className="card" key={stat.name}>
            <div>
              <dt className="card__title">{stat.name}</dt>
              <dd
                style={{
                  color: 'var(--color-text)',
                  fontSize: '1.5rem',
                  fontWeight: '600',
                  letterSpacing: '-0.025em',
                  lineHeight: '2.5rem',
                  margin: 0,
                }}
              >
                {stat.value.toLocaleString()}
              </dd>
            </div>
            {stat.rate && <dd className="card__action">{stat.rate}</dd>}
          </div>
        ))}
      </div>
    </div>
  )
}
