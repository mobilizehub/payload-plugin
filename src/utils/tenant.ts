import type { CollectionConfig, Field, FieldHook, PayloadRequest, Where } from 'payload'

import type { MobilizehubPluginConfig } from '../types/index.js'

import { relationID } from '../actions/definitions.js'

export type TenantId = number | string

type TenantsConfig = Pick<MobilizehubPluginConfig, 'tenants'>

export const DEFAULT_TENANT_FIELD = 'tenant'

/**
 * The name of the tenant relationship field, or `undefined` when the plugin
 * isn't multi-tenant. Every tenant helper is a no-op when this is undefined, so
 * single-tenant installs behave exactly as if tenancy didn't exist.
 */
export const tenantField = (config: TenantsConfig): string | undefined =>
  config.tenants
    ? (typeof config.tenants === 'object' && config.tenants.field) || DEFAULT_TENANT_FIELD
    : undefined

/**
 * The tenant ID on a document, populated or not.
 */
export const tenantOf = (
  config: TenantsConfig,
  doc: null | Record<string, unknown> | undefined,
): TenantId | undefined => {
  const field = tenantField(config)

  return field && doc ? relationID(doc[field]) : undefined
}

/**
 * Narrows a query to one tenant's documents.
 *
 * When tenancy is on but the tenant is unknown, the query only matches
 * documents without a tenant, so a missing tenant can never widen a query to
 * every organisation's data.
 */
export const withTenant = (
  config: TenantsConfig,
  where: Where,
  tenantId: TenantId | undefined,
): Where => {
  const field = tenantField(config)

  if (!field) {
    return where
  }

  return {
    and: [
      where,
      { [field]: tenantId === undefined ? { exists: false } : { equals: tenantId } },
    ],
  }
}

/**
 * The data that stamps a new document with its tenant, to spread into
 * `payload.create`'s data.
 */
export const tenantData = (
  config: TenantsConfig,
  tenantId: TenantId | undefined,
): Record<string, TenantId> => {
  const field = tenantField(config)

  return field && tenantId !== undefined ? { [field]: tenantId } : {}
}

/**
 * Marks a request as trusted server code, for the plugin's public endpoints,
 * Stripe webhook and jobs.
 *
 * `@payloadcms/plugin-multi-tenant` only lets a write set a tenant when the
 * user belongs to that tenant, or when there is no user and the request came
 * from the Local API. A visitor logged in to another organisation (the admin
 * cookie reaches a same-domain frontend), or a job run through
 * `/api/payload-jobs/run`, would otherwise be rejected. These writes take the
 * tenant from the action, fundraiser, broadcast or Stripe event, never from
 * the client, so the user is dropped and the request treated as local.
 */
export const trustServerRequest = (config: TenantsConfig, req: PayloadRequest): void => {
  if (tenantField(config)) {
    req.user = null
    req.payloadAPI = 'local'
  }
}

/**
 * The top-level fields that are unique across the database in a single-tenant
 * install and become unique within each tenant when tenancy is on.
 */
const TENANT_UNIQUE_FIELDS = ['name', 'slug']

/**
 * The `beforeDuplicate` hook Payload gives unique text fields, which it skips
 * once the field is no longer `unique`. Without it a duplicate keeps the
 * original's value and breaks the per-tenant unique index.
 */
const appendCopy: FieldHook = ({ value }) =>
  typeof value === 'string' && value.trim() ? `${value} - Copy` : undefined

/**
 * Makes a collection's `name` and `slug` fields unique within each tenant
 * instead of across the database, so two organisations can each have a
 * petition with the slug `save-the-park`.
 *
 * The tenant field itself isn't added here: the tenancy plugin adds it (for
 * `@payloadcms/plugin-multi-tenant`, list the collection in its `collections`
 * option and register it after this plugin).
 */
export const scopeCollectionToTenant = (
  collection: CollectionConfig,
  field: string,
): CollectionConfig => {
  const scoped: string[] = []

  const fields = collection.fields.map((f): Field => {
    if ('name' in f && TENANT_UNIQUE_FIELDS.includes(f.name) && 'unique' in f && f.unique) {
      scoped.push(f.name)
      const hooks = 'hooks' in f ? f.hooks : undefined

      return {
        ...f,
        hooks: {
          ...hooks,
          beforeDuplicate: hooks?.beforeDuplicate?.length ? hooks.beforeDuplicate : [appendCopy],
        },
        index: true,
        unique: false,
      } as Field
    }

    return f
  })

  if (!scoped.length) {
    return collection
  }

  return {
    ...collection,
    fields,
    indexes: [
      ...(collection.indexes || []),
      ...scoped.map((name) => ({ fields: [field, name], unique: true })),
    ],
  }
}
