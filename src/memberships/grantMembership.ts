import type { PayloadRequest } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { getCollectionSlugs } from '../utils/collection-slugs.js'
import { tenantData } from '../utils/tenant.js'

export type MemberSource = 'action' | 'manual' | 'subscription'

type GrantMembershipArgs = {
  contact: number | string
  membership: number | string
  source: Exclude<MemberSource, 'manual'>
  startedAt?: string
  /**
   * The submission or first transaction that made the contact a member.
   */
  submission: { relationTo: string; value: number | string }
  tenant?: number | string
}

/**
 * Makes a contact a member, unless they already have the membership active.
 *
 * @returns whether a member was created
 */
export async function grantMembership(
  pluginConfig: MobilizehubPluginConfig,
  req: PayloadRequest,
  { contact, membership, source, startedAt, submission, tenant }: GrantMembershipArgs,
): Promise<boolean> {
  const members = getCollectionSlugs(pluginConfig).members

  const { totalDocs } = await req.payload.count({
    collection: members,
    overrideAccess: true,
    req,
    where: {
      and: [
        { contact: { equals: contact } },
        { membership: { equals: membership } },
        { status: { equals: 'active' } },
      ],
    },
  })

  if (totalDocs) {
    req.payload.logger.info(
      { contact, membership },
      'Contact already has this membership active; none added',
    )
    return false
  }

  await req.payload.create({
    collection: members,
    data: {
      contact,
      membership,
      source,
      startedAt: startedAt ?? new Date().toISOString(),
      status: 'active',
      submission,
      ...tenantData(pluginConfig, tenant),
    },
    overrideAccess: true,
    req,
  })

  return true
}
