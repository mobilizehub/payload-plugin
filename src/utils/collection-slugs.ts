import type { CollectionSlug } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

/**
 * The plugin options that can rename a collection.
 */
export type CollectionSlugOverrides = Partial<
  Pick<
    MobilizehubPluginConfig,
    | 'broadcastsOverrides'
    | 'contactsOverrides'
    | 'donationsOverrides'
    | 'emailsOverrides'
    | 'formsOverrides'
    | 'formSubmissionsOverrides'
    | 'lettersOverrides'
    | 'letterSubmissionsOverrides'
    | 'membershipsOverrides'
    | 'membersOverrides'
    | 'petitionSignaturesOverrides'
    | 'petitionsOverrides'
    | 'tagsOverrides'
    | 'transactionsOverrides'
  >
>

export type CollectionSlugs = {
  broadcasts: CollectionSlug
  contacts: CollectionSlug
  donations: CollectionSlug
  emails: CollectionSlug
  emailUnsubscribeTokens: CollectionSlug
  forms: CollectionSlug
  formSubmissions: CollectionSlug
  letters: CollectionSlug
  letterSubmissions: CollectionSlug
  members: CollectionSlug
  memberships: CollectionSlug
  petitions: CollectionSlug
  petitionSignatures: CollectionSlug
  tags: CollectionSlug
  transactions: CollectionSlug
}

/**
 * Resolves the slug of every plugin collection, honouring `*Overrides.slug`.
 *
 * Every relationship, join, query and endpoint that names a plugin collection
 * should take its slug from here, so renaming a collection can't leave a
 * hardcoded default behind.
 */
export function getCollectionSlugs(config: CollectionSlugOverrides): CollectionSlugs {
  return {
    broadcasts: config.broadcastsOverrides?.slug || 'broadcasts',
    contacts: config.contactsOverrides?.slug || 'contacts',
    donations: config.donationsOverrides?.slug || 'donations',
    emails: config.emailsOverrides?.slug || 'emails',
    // Internal to the plugin, so there's no override for it.
    emailUnsubscribeTokens: 'emailUnsubscribeTokens',
    forms: config.formsOverrides?.slug || 'forms',
    formSubmissions: config.formSubmissionsOverrides?.slug || 'formSubmissions',
    letters: config.lettersOverrides?.slug || 'letters',
    letterSubmissions: config.letterSubmissionsOverrides?.slug || 'letterSubmissions',
    members: config.membersOverrides?.slug || 'members',
    memberships: config.membershipsOverrides?.slug || 'memberships',
    petitions: config.petitionsOverrides?.slug || 'petitions',
    petitionSignatures: config.petitionSignaturesOverrides?.slug || 'petitionSignatures',
    tags: config.tagsOverrides?.slug || 'tags',
    transactions: config.transactionsOverrides?.slug || 'transactions',
  }
}
