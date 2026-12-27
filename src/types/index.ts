import type { BasePayload, CollectionConfig, CollectionSlug, Field, PayloadRequest } from 'payload'

export type FieldsOverride = (args: { defaultFields: Field[] }) => Field[]

export type CollectionOverride = { fields?: FieldsOverride } & Partial<
  Omit<CollectionConfig, 'fields'>
>

/**
 * Contact type
 */
export type Contact = {
  createdAt?: string
  email?: string
  emailOptIn: boolean
  firstName?: string
  id: number | string
  lastName?: string
  tags?: {
    createdAt?: string
    id: number | string
    name?: string
    updatedAt?: string
  }[]
  updatedAt?: string
}

/**
 * Unsubscribe token input structure
 */
export interface UnsubscribeTokenInput {
  timestamp: number
  tokenId: string
}

/**
 * Unsubscribe token record structure
 */
export type UnsubscribeTokenRecord = {
  emailId?: number | string
  id: string
}

/**
 * Email activity types
 */
export type EmailStatus =
  | 'bounced'
  | 'complained'
  | 'delivered'
  | 'failed'
  | 'queued'
  | 'sent'
  | 'unsubscribed'

/**
 * Email activity types from providers
 */
export type EmailActivityType =
  | 'bounced'
  | 'clicked'
  | 'complained'
  | 'delivered'
  | 'delivery_delayed'
  | 'failed'
  | 'opened'
  | 'received'
  | 'sent'

/**
 * Email message structure
 */
export type EmailMessage = {
  from: string
  html: string
  idempotencyKey?: string
  markdown?: string
  plainText?: string
  previewText?: string
  replyTo?: string
  subject: string
  to: string
  token?: string
}

/**
 * Result of a webhook call.
 *
 * A status of 400 or above is returned to the provider as an error response,
 * which is how an adapter asks for the event to be redelivered. `code` and
 * `message` populate that response; `body` is only used on success.
 */
export type WebhookResult = {
  body?: unknown
  code?: string
  message?: string
  status: number
}

/**
 * Email adapter interface for sending emails
 */
export type EmailAdapter = ({ payload }: { payload: BasePayload }) => {
  defaultFromAddress: string
  defaultFromName: string
  name: string
  /**
   * Turns a message into the HTML that gets stored and sent. May be async so
   * templates that render off the main thread (react-email, MJML) can be used
   * directly.
   */
  render: (args: EmailMessage) => Promise<string> | string
  sendEmail: (args: EmailMessage) => Promise<{ providerId: string } | void>
  webhookHandler?: (
    req: PayloadRequest,
    options: EmailWebhookHandlerOptions,
  ) => Promise<void | WebhookResult>
}

/**
 * Passed to an adapter's `webhookHandler` by the plugin's webhook endpoint.
 */
export type EmailWebhookHandlerOptions = {
  /**
   * The emails collection's slug, which `emailsOverrides.slug` can change.
   * Adapters that update email documents should use it instead of `'emails'`.
   */
  emailsSlug: CollectionSlug
}

/**
 * A currency payments can be taken in.
 */
export type Currency = {
  /**
   * ISO 4217 code, e.g. 'NZD'.
   */
  code: string
  /**
   * Digits after the decimal point: 2 for NZD, 0 for JPY. Amounts sent to
   * Stripe and stored on transactions are in the smallest unit, so $25.00 is
   * 2500.
   */
  decimals: number
}

/**
 * Payments through Stripe: donations, memberships and the transactions they
 * create.
 */
export type PaymentsConfig = {
  /**
   * The currencies donations can choose from.
   */
  currencies: Currency[]
  /**
   * @default the first currency
   */
  defaultCurrency?: string
  /**
   * Set to false to turn off donations.
   * @default true
   */
  donations?: boolean
  stripe: {
    /**
     * The account's secret key. `sk_test_` keys use test mode, `sk_live_`
     * keys live mode. Restricted keys (`rk_`) work too.
     */
    secretKey: string
    /**
     * The webhook endpoint's signing secret (`whsec_…`). From the endpoint
     * added in the Stripe Dashboard, or from `stripe listen` locally.
     */
    webhookSecret?: string
  }
}

export type MobilizehubPluginConfig = {
  /**
   * Broadcasts task configuration
   */
  broadcastConfig?: {
    /**
     * Batch size for processing contacts in the broadcasts task.
     * Higher values process faster but use more memory.
     * @default 100
     */
    batchSize?: number
    /**
     * Optional custom queue name for the broadcasts task
     * @default 'send-broadcasts'
     */
    broadcastQueueName?: string
    /**
     * Optional custom queue name for the email sending task
     * @default 'send-email'
     */
    emailQueueName?: string
    /**
     * Cron schedule for the broadcasts task
     * On schedule the task will run to process and send pending broadcasts
     * @default '5 * * * *' (every 5 minutes)
     */
    taskSchedule?: string
  }
  /**
   * Overrides for the broadcasts collection
   */
  broadcastsOverrides?: CollectionOverride
  /**
   * Overrides for the contacts collection
   */
  contactsOverrides?: CollectionOverride
  /**
   * Disable the plugin
   */
  disabled?: boolean
  /**
   * Overrides for the donations collection. Only used when payments are on.
   */
  donationsOverrides?: CollectionOverride
  /**
   * Email adapter for sending emails
   */
  email: EmailAdapter
  /**
   * Overrides for the emails collection
   */
  emailsOverrides?: CollectionOverride
  /**
   * Overrides for the forms collection
   */
  formsOverrides?: CollectionOverride
  /**
   * Overrides for the form submissions collection
   */
  formSubmissionsOverrides?: CollectionOverride
  /**
   * Letters configuration
   */
  letterConfig?: {
    /**
     * Maximum length, in characters, of a letter body edited by a contact.
     * Bodies longer than this are truncated before the submission is stored.
     * @default 10000
     */
    maxBodyLength?: number
  }
  /**
   * Set to false to turn off letters: no letters or letter submissions
   * collections, no submission endpoint, and no link from emails to letter
   * submissions.
   * @default true
   */
  letters?: boolean
  /**
   * Overrides for the letters collection
   */
  lettersOverrides?: CollectionOverride
  /**
   * Overrides for the letter submissions collection
   */
  letterSubmissionsOverrides?: CollectionOverride
  /**
   * Set to false to turn off memberships: no memberships or members
   * collections, and no Membership field on actions.
   * @default true
   */
  memberships?: boolean
  /**
   * Overrides for the memberships collection. Only used when memberships are on.
   */
  membershipsOverrides?: CollectionOverride
  /**
   * Overrides for the members collection, which links contacts to their
   * memberships. Only used when memberships are on.
   */
  membersOverrides?: CollectionOverride
  /**
   * Take donations through Stripe. Payments are off unless
   * this is set. Needs the `stripe` package installed.
   */
  payments?: PaymentsConfig
  /**
   * Set to false to turn off petitions: no petitions or petition signatures
   * collections, and no signature endpoint.
   * @default true
   */
  petitions?: boolean
  /**
   * Overrides for the petition signatures collection
   */
  petitionSignaturesOverrides?: CollectionOverride
  /**
   * Overrides for the petitions collection
   */
  petitionsOverrides?: CollectionOverride
  /**
   * Overrides for the tags collection
   */
  tagsOverrides?: CollectionOverride
  /**
   * Run several organisations (tenants) from one install and database.
   * @default false
   *
   * The plugin scopes everything it does on the server to a tenant: contacts,
   * submissions, payments, broadcasts and the emails they send. Slugs and tag
   * names become unique within each tenant rather than across the database.
   *
   * The tenant relationship field, admin tenant selector and access control
   * come from a tenancy plugin, normally `@payloadcms/plugin-multi-tenant`,
   * registered after this plugin with `mobilizehubTenantCollections()` in its
   * `collections` option.
   */
  tenants?:
    | {
        /**
         * The tenant relationship field on each collection.
         * @default 'tenant'
         */
        field?: string
      }
    | boolean
  /**
   * Overrides for the transactions collection. Only used when payments are on.
   */
  transactionsOverrides?: CollectionOverride
}
