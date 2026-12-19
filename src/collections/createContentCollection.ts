import type { CollectionConfig, Field, Tab } from 'payload'

import type { CollectionOverride } from '../types/index.js'

import { createNameField } from '../fields/name.js'
import { createPublishedAtField } from '../fields/publishedAt.js'
import { createSlugField } from '../fields/slug.js'
import { createStatusField } from '../fields/status.js'
import { scopeCollectionToTenant } from '../utils/tenant.js'

export type CreateContentCollectionOptions = {
  /**
   * Fields to render in the Content tab.
   */
  contentFields: Field[]
  /**
   * Payload's hierarchy (parent/child documents). Off by default.
   * @default false
   */
  hierarchy?: CollectionConfig['hierarchy']
  /**
   * Labels for the collection.
   */
  labels?: CollectionConfig['labels']
  /**
   * Optional overrides for the collection config, including a fields callback
   * that receives the default fields and returns a new set.
   */
  overrides?: CollectionOverride
  /**
   * Extra fields shown in the sidebar, below name, status, slug and publishedAt.
   */
  sidebarFields?: Field[]
  /**
   * The collection slug.
   */
  slug: string
  /**
   * Extra tabs shown after the Content tab.
   */
  tabs?: Tab[]
  /**
   * In a multi-tenant install, the tenant relationship field (added by the
   * tenancy plugin). Slugs are then unique within each tenant rather than
   * across the database.
   */
  tenantField?: string
}

/**
 * Puts a field in the sidebar. Only top-level fields can be placed there.
 */
const inSidebar = (field: Field): Field =>
  'name' in field || field.type === 'row' || field.type === 'collapsible'
    ? ({ ...field, admin: { ...field.admin, position: 'sidebar' } } as Field)
    : field

/**
 * Creates a Payload collection config with the structure used by the plugin's
 * forms, petitions and letters collections:
 *
 * - Main area: a Content tab followed by any extra tabs
 * - Sidebar: name, status, slug, publishedAt, then any sidebarFields
 *
 * `name` and `slug` are top-level fields, which Payload's hierarchy feature
 * needs in order to find them.
 *
 * @example
 * createContentCollection({
 *   slug: 'pages',
 *   contentFields: [{ name: 'blocks', type: 'blocks', blocks: [...] }],
 *   tabs: [{ label: 'SEO', fields: [...] }],
 * })
 */
export const createContentCollection = ({
  slug,
  contentFields,
  hierarchy = false,
  labels,
  overrides,
  sidebarFields = [],
  tabs = [],
  tenantField,
}: CreateContentCollectionOptions): CollectionConfig => {
  const defaultFields: Field[] = [
    inSidebar(createNameField()),
    createStatusField(),
    createSlugField(),
    inSidebar(createPublishedAtField()),
    ...sidebarFields.map(inSidebar),
    {
      type: 'tabs',
      tabs: [{ fields: contentFields, label: 'Content' }, ...tabs],
    },
  ]

  const collection: CollectionConfig = {
    hierarchy,
    ...(overrides || {}),
    ...(labels || overrides?.labels ? { labels: { ...labels, ...overrides?.labels } } : {}),
    slug: overrides?.slug || slug,
    access: {
      // Published documents are public; drafts are for logged-in users only.
      read: ({ req }) => (req.user ? true : { status: { equals: 'published' } }),
      ...(overrides?.access || {}),
    },
    admin: {
      ...(overrides?.admin || {}),
      defaultColumns: overrides?.admin?.defaultColumns || ['id', 'name', 'slug', 'status'],
      hidden: overrides?.admin?.hidden ?? false,
      useAsTitle: overrides?.admin?.useAsTitle || 'name',
    },
    fields: overrides?.fields ? overrides.fields({ defaultFields }) : defaultFields,
    hooks: {
      ...(overrides?.hooks || {}),
    },
  }

  return tenantField ? scopeCollectionToTenant(collection, tenantField) : collection
}
