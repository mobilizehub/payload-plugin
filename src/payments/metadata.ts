import { CONTACT_FIELD_DEFINITIONS } from '../fields/contact-fields.js'

/**
 * The metadata key holding the fundraiser's ID. A PaymentIntent without it
 * wasn't started by a fundraiser, and isn't recorded.
 */
export const FUNDRAISER_METADATA_KEY = 'mobilizehub_fundraiser'

/**
 * The metadata key holding a recurring donation's frequency, on its
 * subscription. One-off donations don't set it.
 */
export const FREQUENCY_METADATA_KEY = 'mobilizehub_frequency'

/**
 * The metadata key holding the fundraiser's tenant in a multi-tenant install,
 * so a donation can still be recorded against its tenant if the fundraiser is
 * deleted before Stripe confirms it. JSON, so numeric and text IDs both come
 * back as they went in.
 */
export const TENANT_METADATA_KEY = 'mobilizehub_tenant'

/**
 * The tenant as Stripe metadata, or nothing outside a multi-tenant install.
 */
export const tenantMetadata = (tenantId: number | string | undefined): Record<string, string> =>
  tenantId === undefined ? {} : { [TENANT_METADATA_KEY]: JSON.stringify(tenantId) }

/**
 * Reads the tenant back from metadata written by `tenantMetadata`.
 */
export function tenantFromMetadata(
  metadata: null | Record<string, string> | undefined,
): number | string | undefined {
  const value = metadata?.[TENANT_METADATA_KEY]

  if (!value) {
    return undefined
  }

  try {
    const parsed: unknown = JSON.parse(value)
    return typeof parsed === 'number' || typeof parsed === 'string' ? parsed : undefined
  } catch {
    return undefined
  }
}

const CONTACT_PREFIX = 'contact_'

/**
 * Stripe's limit on a metadata value's length.
 */
const MAX_VALUE_LENGTH = 500

const CONTACT_FIELDS: readonly string[] = CONTACT_FIELD_DEFINITIONS.map(({ name }) => name)

/**
 * The contact's submitted details as Stripe metadata, one `contact_<field>`
 * key per standard contact field. Anything else in `data` is dropped, so a
 * request can't fill the metadata with arbitrary keys.
 */
export function contactMetadata(data: Record<string, unknown>): Record<string, string> {
  const metadata: Record<string, string> = {}

  for (const field of CONTACT_FIELDS) {
    const value = data[field]

    if (typeof value === 'string' && value !== '') {
      metadata[`${CONTACT_PREFIX}${field}`] = value.slice(0, MAX_VALUE_LENGTH)
    } else if (typeof value === 'boolean' || typeof value === 'number') {
      metadata[`${CONTACT_PREFIX}${field}`] = String(value)
    }
  }

  return metadata
}

/**
 * Reads the contact's details back from metadata written by
 * `contactMetadata`. Opt-ins come back as booleans.
 */
export function contactFromMetadata(
  metadata: null | Record<string, string> | undefined,
): Record<string, unknown> {
  const data: Record<string, unknown> = {}

  for (const field of CONTACT_FIELDS) {
    const value = metadata?.[`${CONTACT_PREFIX}${field}`]

    if (value !== undefined) {
      data[field] = field.endsWith('OptIn') ? value === 'true' : value
    }
  }

  return data
}
