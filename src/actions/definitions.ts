import type { CollectionSlug } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { getCollectionSlugs } from '../utils/collection-slugs.js'

/**
 * Describes one kind of action a contact can take (submit a form, sign a
 * petition, send a letter). The shared collection, hook and endpoint factories
 * are built from it.
 */
export type ActionDefinition = {
  /**
   * The action collection's slug, e.g. 'forms'.
   */
  collectionSlug: CollectionSlug
  /**
   * Which action this is, independent of any renamed slug.
   */
  key: ActionKey
  /**
   * The noun for the action, used in log and error messages, e.g. 'form'.
   */
  noun: string
  /**
   * The relationship field on a submission that points at the action, e.g. 'form'.
   */
  relationField: string
  /**
   * The noun for a submission, used in log messages, e.g. 'form submission'.
   */
  submissionNoun: string
  /**
   * The submissions collection's slug, e.g. 'formSubmissions'.
   */
  submissionsSlug: CollectionSlug
}

export type ActionKey = 'forms' | 'fundraisers' | 'letters' | 'petitions'

export type ActionDefinitions = {
  forms: ActionDefinition
  fundraisers: ActionDefinition
  letters: ActionDefinition
  petitions: ActionDefinition
}

export const getActionDefinitions = (pluginConfig: MobilizehubPluginConfig): ActionDefinitions => {
  const slugs = getCollectionSlugs(pluginConfig)

  return {
    forms: {
      collectionSlug: slugs.forms,
      key: 'forms',
      noun: 'form',
      relationField: 'form',
      submissionNoun: 'form submission',
      submissionsSlug: slugs.formSubmissions,
    },
    fundraisers: {
      collectionSlug: slugs.fundraisers,
      key: 'fundraisers',
      noun: 'fundraiser',
      relationField: 'fundraiser',
      submissionNoun: 'donation',
      submissionsSlug: slugs.transactions,
    },
    letters: {
      collectionSlug: slugs.letters,
      key: 'letters',
      noun: 'letter',
      relationField: 'letter',
      submissionNoun: 'letter submission',
      submissionsSlug: slugs.letterSubmissions,
    },
    petitions: {
      collectionSlug: slugs.petitions,
      key: 'petitions',
      noun: 'petition',
      relationField: 'petition',
      submissionNoun: 'petition signature',
      submissionsSlug: slugs.petitionSignatures,
    },
  }
}

/**
 * Normalises a relationship value, which may be populated, to its ID.
 */
export const relationID = (value: unknown): number | string | undefined => {
  if (value && typeof value === 'object' && 'id' in value) {
    return (value as { id: number | string }).id
  }

  return typeof value === 'number' || typeof value === 'string' ? value : undefined
}
