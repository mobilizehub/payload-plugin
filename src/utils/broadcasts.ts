import type { PayloadRequest, Where } from 'payload'

import type { CollectionSlugs } from './collection-slugs.js'

export type BroadcastStatus = 'cancelled' | 'draft' | 'failed' | 'scheduled' | 'sending' | 'sent'

type AudienceBroadcast = {
  tags?: unknown
  to?: null | string
}

/**
 * The contacts a broadcast goes to: opted-in contacts, limited to the
 * broadcast's tags when it targets tags.
 */
export function buildAudienceWhere(broadcast: AudienceBroadcast): Where {
  const conditions: Where[] = [{ emailOptIn: { equals: true } }]

  if (broadcast.to === 'tags' && Array.isArray(broadcast.tags) && broadcast.tags.length > 0) {
    const tagIds = (broadcast.tags as unknown[]).map((tag) =>
      tag && typeof tag === 'object' ? (tag as { id: number | string }).id : tag,
    )
    conditions.push({ tags: { in: tagIds } })
  }

  return { and: conditions }
}

/**
 * Counts the contacts a broadcast would go to now.
 */
export async function countAudience(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  broadcast: AudienceBroadcast,
): Promise<number> {
  const { totalDocs } = await req.payload.count({
    collection: slugs.contacts,
    overrideAccess: true,
    req,
    where: buildAudienceWhere(broadcast),
  })

  return totalDocs
}

/**
 * Moves a broadcast to 'sending', recording its audience size and resetting
 * the batch cursor. The send-broadcasts job then queues its emails.
 */
export async function startSending(
  req: PayloadRequest,
  slugs: CollectionSlugs,
  broadcast: { id: number | string } & AudienceBroadcast,
): Promise<number> {
  const contactsCount = await countAudience(req, slugs, broadcast)

  await req.payload.update({
    id: broadcast.id,
    collection: slugs.broadcasts,
    data: {
      meta: {
        contactsCount,
        lastProcessedContactId: null,
        processedCount: 0,
      },
      scheduledAt: null,
      status: 'sending',
    },
    overrideAccess: true,
    req,
  })

  return contactsCount
}
