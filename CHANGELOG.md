# @mobilizehub/payload-plugin

## 0.20.0

### Minor Changes

- e54881e: Action pages get a Settings tab for how the action works, ahead of the Form tab: a donation's currency, amounts, frequencies and membership, a letter's recipient email and whether senders can edit it, and every action's tags. The autoresponse moves to its own Autoresponse tab after the Form tab. A donation's payments are listed on a Transactions tab.

  Broadcasts get a Settings tab for the from name, reply to and recipients, which were in the sidebar. A contact's Stripe customer and a donation's Stripe product are in the sidebar. An action's tags and membership are labelled "Tag contacts with" and "Give membership", and a letter's target and email are labelled "Recipient name" and "Recipient email". Field descriptions are removed. Field names are unchanged, but `fields` overrides receive the new layout in `defaultFields`.

- e54881e: Rename fundraisers to donations. A donation takes one-off payments and monthly or yearly subscriptions, following Stripe's terms. This is a breaking change:
  - The `fundraisers` collection is now `donations`: `payments.fundraisers` is `payments.donations`, `fundraisersOverrides` is `donationsOverrides`, and a transaction's `fundraiser` field is `donation`.
  - A donation's `donations` join field is now `transactions`.
  - The endpoint `POST /api/fundraisers.createDonation` is now `POST /api/donations.createPayment`, and takes `donationId` in place of `fundraiserId`.
  - `FundraiserProvider`, `useFundraiser`, `FundraiserProviderProps` and `FundraiserContextValue` are now `DonationProvider`, `useDonation`, `DonationProviderProps` and `DonationContextValue`, and the provider takes a `donation` prop. `createDonation`, `CreatedDonation`, `DonationArgs` and `DonationStatus` are now `createPayment`, `CreatedPayment`, `PaymentArgs` and `PaymentStatus`. `FundraiserDetails` is now `DonationDetails`.
  - The Stripe metadata key `mobilizehub_fundraiser` is now `mobilizehub_donation`. Payments and subscriptions started before upgrading aren't recorded, including renewals of existing monthly and yearly subscriptions, unless you rename the key on those subscriptions in Stripe.

- e54881e: Add memberships: a form, petition, letter or donation can name a membership, and the contacts who take the action become members. A member from a monthly or yearly subscription follows its status. Users can add members by hand. Set `memberships: false` to turn them off.

## 0.19.0

### Minor Changes

- ac44467: Run several organisations from one install with the new `tenants` option.
  - **With `tenants` on**, slugs and tag names are unique within each organisation, contacts belong to one organisation, and submissions, donations, broadcasts and emails are scoped to the organisation of the document they came from.
  - **`mobilizehubTenantCollections`** from `@mobilizehub/payload-plugin/helpers` lists the plugin's collections for `@payloadcms/plugin-multi-tenant`, which provides the tenant field, admin selector and access control.
  - **`createContentCollection`** takes a `tenantField` option, so your own collections' slugs can be unique per organisation too.

  See **Multiple organisations** in the README.

## 0.18.1

### Patch Changes

- d4a0b75: Fix the admin marking every contact field on a form as invalid (e.g. "4 errors" with four fields). The Add drawer now lists every field type; adding one that's already on the form is rejected on save.

## 0.18.0

### Minor Changes

- bc5fe40: Take donations through Stripe with fundraisers.
  - **Fundraisers** are action pages with a currency, suggested amounts, a minimum and the frequencies they offer: one-off, monthly or yearly. Contacts pay on your page with Stripe's Payment Element.
  - **Transactions** record each payment Stripe confirms, along with renewals, refunds made in the Stripe Dashboard, and recurring donations that lapse or are cancelled. Recording a payment creates or updates the contact, and applies the fundraiser's tags and autoresponse.
  - **`FundraiserProvider` and `useFundraiser`** from `@mobilizehub/payload-plugin/stripe` give you a headless donation form.

  Payments are off until you set `payments` and install `stripe`, `@stripe/stripe-js` and `@stripe/react-stripe-js`. Then add the webhook endpoint in the Stripe Dashboard. See **Payments** in the README.

## 0.17.1

### Patch Changes

- 9e15e37: Require `payload@^4.0.0-beta.15`, which includes critical security fixes.

## 0.17.0

### Minor Changes

- b2b523a: Broadcast name is now required, like the name on forms, petitions, letters, tags and content collections.

  **Migration:** the `name` column on broadcasts becomes `NOT NULL`. Before running the migration (`payload migrate:create`), give a name to any existing broadcast that has none, or the migration will fail.

- b2b523a: Make the plugin's collections behave more consistently.
  - **Contacts** now list petition signatures and letters sent on the Submissions tab, alongside form submissions. Each list only appears when that feature is turned on.
  - **Content collections** (forms, petitions, letters and anything built with `createContentCollection`) are only publicly readable when published. Drafts can still be read by logged-in users. Pass `overrides.access.read` to change this.
  - **Broadcasts** can only be deleted while they're drafts, the same rule as editing.
  - **Tags** now show in the admin nav by default (set `tagsOverrides.admin.hidden: true` to hide them), and tag names must be unique.
  - **Letters**: the target email is marked as required, matching its validation.
  - Clearer, consistent field descriptions on petitions, letters, broadcasts and contacts.

  **Migration:** tag names get a unique index. Before running the migration (`payload migrate:create`), rename or merge any tags that share a name, or the migration will fail.

### Patch Changes

- b2b523a: The send-autoresponse job now accepts only the actions that are turned on. With `petitions: false` or `letters: false`, those actions no longer appear in the job's input or in your generated types.
- b2b523a: Remove the "This is for internal reference only." description from the broadcast name field, so it matches the name field on the other collections.

## 0.16.0

### Minor Changes

- 0c2fd07: Remove localization from plugin fields. The admin no longer shows a locale label (such as "English") next to these fields when the project has Payload localization turned on.

  The affected fields are:
  - Broadcasts: reply to, subject, preview text and content.
  - Forms, petitions and letters: legend and submit button label.
  - Autoresponses: reply to, subject, preview text and content.
  - Confirmation message.

  **Migration:** only projects that have Payload `localization` configured are affected. In those projects the fields move from the `*_locales` tables back onto their parent tables, so generate and run a migration (`payload migrate:create`) and copy the existing default-locale values across before deploying. Projects without localization have no schema change.

## 0.15.1

### Patch Changes

- e022d40: Tidy the admin edit screens and make labels consistent across the plugin.

  Layout:
  - `name` moves to the top of the sidebar: on broadcasts it was inside a Settings tab, and on forms, petitions and letters it was at the top of the main area.
  - The broadcast sender (from name, from address, reply-to) and audience (to, tags) move to the sidebar, below the status.
  - The broadcast Settings tab is gone. The Content tab holds the subject, preview text and content, followed by Preview and Metrics.

  Labels:
  - The sender fields are labelled "From name" and "From address", on broadcasts and on form, petition and letter autoresponses. Broadcasts previously showed two fields labelled "Name".
  - Field labels use sentence case: "Preview text", "Reply to", "Published at", "First name", "Letter target", "By tags" and so on, instead of a mix of sentence case and Title Case. New form fields also default to sentence-case labels, such as "First name" and "Zip code".
  - Admin headings and collection names follow suit: "Email preview", "Email events", "Send test", "Form submissions" and "Petition signatures".
  - Letter submissions are labelled "Letter submissions" instead of "Letters", which clashed with the letters collection.

  Field names are unchanged, so there's no schema or data migration.

## 0.15.0

### Minor Changes

- 59c99ea: Support Payload 4, with breaking changes. Stay on 0.14.x for Payload 3.

  ### Upgrading
  1. Upgrade to `payload@^4.0.0-beta.14` and Node `^24.22.3 || >=26.13.1`, following Payload's "3.0 to 4.0" migration guide. On an existing SQL database, run its array and block row-ID migration first; the plugin's collections use both.
  2. Re-enter as a URL any form, petition or letter redirect that points at a document. The `type` and `reference` columns are dropped.
  3. Run the `send-emails` queue (or your `broadcastConfig.emailQueueName`) if you don't already. Autoresponses are now sent from it.
  4. Update custom email adapters' `webhookHandler` to use the new `{ emailsSlug }` argument.
  5. Update any collections built with `createContentCollection` for its new layout.
  6. Generate and run a migration for the schema changes listed below.

  ### Breaking changes
  - **Payload 4 and Node 24 are required.** Payload 3 is no longer supported.
  - **New peer dependencies:** `@payloadcms/richtext-lexical`, `@payloadcms/ui`, `react` and `react-dom`, which the plugin already used at runtime. Like Payload's own plugins, it no longer declares `engines`; Payload sets the Node version.
  - **Redirects are URL-only.** Forms, petitions and letters lose the `type` (internal link or custom URL) and `reference` fields. A redirect is the `url` field, which must be a site path, such as `/thank-you`, or an `http(s)` URL.
  - **Autoresponses are sent by a job.** A `send-autoresponse` job on the emails queue sends them, not the request, and retries failed sends.
  - **`webhookHandler` takes a required second argument,** `{ emailsSlug }`, with the emails collection's slug. Adapters that update email documents must use it instead of `'emails'`.
  - **`createContentCollection` has a new layout.** `name` is a top-level field, and `status`, `slug` and `publishedAt` are in the sidebar, replacing the Settings tab. It takes new `sidebarFields`, `tabs`, `labels` and `hierarchy` (off by default) options.
  - **Schema changes:**
    - The unsubscribe tokens collection's `expiresAt` field is removed.
    - The broadcast's `meta.lastProcessedContactId` field changes from a number to text, and starts empty instead of `0`.
    - Broadcasts gain `scheduledAt` and `sentAt` fields, and `scheduled` and `cancelled` statuses.
    - The plugin's collections turn off Payload 4's version history (`versions`), which it enables by default, and the emails, unsubscribe tokens and submission collections turn off its `createdBy`/`updatedBy` fields (`authorship`). Set either in the collection's overrides to turn it back on.
  - **`POST /api/send-broadcast` only accepts drafts,** and returns an error instead of queuing a broadcast twice. It takes an optional `scheduledAt`.

  ### New
  - `petitions: false` and `letters: false` options leave out those collections, their submission collections and endpoints, and the emails collection's `letterSubmission` field.
  - Broadcasts work with UUID IDs (`idType: 'uuid'`).
  - Each unsubscribe is recorded on the email as `unsubscribed` activity, which sets its status to `unsubscribed`. This gives an audit trail of opt-outs, and the broadcast metrics card's Unsubscribed count now reflects it; it was always 0.
  - Forms, petitions and letters share one implementation, so fixes apply to all three.
  - **Broadcast admin:**
    - Schedule a broadcast for later, or unschedule it. The `send-broadcasts` job starts it when it's due.
    - Cancel a broadcast while it's sending. Emails that haven't gone out are skipped.
    - The send confirmation says how many contacts the broadcast will go to.
    - A Preview tab renders the broadcast with your email template as you edit it.
    - The Metrics tab shows sending progress and refreshes while the broadcast sends. It counts sent, delivered, opened, clicked, bounced, unsubscribed, complained and failed emails, with rates.
    - The broadcasts list shows the status and the scheduled and sent dates.
    - A duplicated broadcast starts as a fresh draft.
  - New endpoints `POST /api/cancel-broadcast`, `/api/broadcast-audience` and `/api/broadcast-preview`, for logged-in users.

  ### Fixes
  - **Security:** logged-out requests could edit draft broadcasts through the REST and GraphQL APIs. Editing a draft now requires a logged-in user.
  - **Payload 4 access control:** Payload 4 checks access on Local API calls by default, which broke everything the plugin does without a logged-in user. Internal calls now bypass access control and share the request's transaction; your collections' access rules haven't changed. This fixes:
    - submissions not creating or tagging contacts
    - autoresponses and letters not being sent
    - broadcasts not sending
    - unsubscribe links failing
    - Resend webhooks not updating email status
    - the broadcast metrics card failing to load
  - Unsubscribe links no longer expire. They stopped working 30 days after sending, which anti-spam laws don't allow. The signature still prevents forged links.
  - Unsubscribing finds the contact through the email's `contact` relationship instead of the address the email was sent to, so it still works after the contact changes their address.
  - Renaming a collection with `*Overrides.slug` now works throughout the plugin, including relationships, joins, endpoints, jobs, the metrics card and the Resend webhook handler.
  - Hooks in `emailsOverrides`, `petitionSignaturesOverrides` and `letterSubmissionsOverrides` no longer replace the plugin's own hooks. Replacing them stopped email status syncing, contact creation and tagging, autoresponses and letter delivery.
  - `admin.hidden: false` is respected on the tags and submission collections, which were always hidden.
  - The `slug` field is generated from `name` when left blank. It read a nonexistent `title` field, after validation had already rejected the empty slug.
  - Autoresponses use their reply-to address. It was passed to the template but never to the email adapter.
  - The public submission endpoints no longer include internal error messages in 500 responses. The details are still logged.
  - The send test email drawer shows why a send failed, and the send button reports failures instead of always showing success.
  - The admin components call the API under your configured `serverURL` and `routes.api` instead of `/api`, and refresh the page without a full reload.
  - The admin components use Payload 4's CSS variables, so they're styled in light and dark mode again.
  - When a submission can't create or tag its contact, the log says which step failed and which collections were involved.

## 0.14.0

### Minor Changes

- f219a4b: Add letter campaigns. A `letters` collection holds the campaign: who the letter is addressed to, the
  address it goes to, a subject, and a plain-text body the contact may optionally edit when
  `editable` is set. Each submission lands in `letterSubmissions` and is emailed to the target as a
  single message, with the contact's name appended to the body, sent from the organisation's
  configured address with the contact's address in `Reply-To`. The delivery is recorded in `emails`,
  so letters get the same status tracking and bounce handling as broadcasts.

  New public API: the `POST /api/letters.createSubmission` endpoint, the `sendLetter` React helper,
  and the `lettersOverrides`, `letterSubmissionsOverrides` and `letterConfig` plugin options. The
  `emails` collection gains an optional `letterSubmission` relationship.

## 0.13.0

### Minor Changes

- 231071b: Allow the email adapter's `render` function to be async. It can now return either a `string` or a
  `Promise<string>`, so template libraries that render asynchronously (react-email, MJML) can be used
  without a synchronous wrapper. Existing synchronous `render` implementations are unaffected.

## 0.12.0

### Minor Changes

- 75a5318: feat: per-record email idempotency keys, plus `replyTo`, `previewText` and unsubscribe fixes
  - Generate an idempotency key per email record and store it on the row, instead of deriving it from broadcast and contact IDs — this prevents key collisions between environments sharing a Resend account and makes retries safe
  - Add `idempotencyKey`, `unsubscribeTokenId` and `replyTo` fields to the emails collection, plus a unique index on `(broadcast, contact)` — **consumers will need to create and run a migration**
  - Fix `replyTo`, which was accepted on a broadcast but never sent: it is now stored on the email row and passed to Resend as `reply_to`
  - Fix `previewText`, which was accepted on a broadcast but never used: it is now passed to the `render` function so a template can emit it as a preheader
  - Fix `POST /api/unsubscribe` returning 404 for every valid token: the token lookup ran at Payload's default depth, so `emailId` came back as a populated document rather than an ID and the follow-up lookup always failed. The lookup now runs at depth 0.
  - Resume `queued` email rows left behind by a crash between create and send, rather than treating "a row exists" as "the email was delivered". Resumed rows reuse their stored HTML and key so the payload is byte-identical across attempts
  - Write the unsubscribe token record when resuming a queued row, if the previous attempt ended before creating one, so the link in the already-rendered HTML resolves.
  - Throw `EmailSendError` from the Resend adapter carrying the HTTP status and a `retryable` flag. Non-retryable failures (400 `invalid_idempotency_key`, 409 `invalid_idempotent_request`, 422) mark the email `failed` instead of burning three retries; 429 and 5xx still retry, and 409 responses are logged as errors
  - Add `failed` to the email activity types so permanently failed sends can be recorded
  - Include the broadcast's `replyTo` and `previewText` in test sends, matching a real send

## 0.11.0

### Minor Changes

- 785f3d2: feat!: replace built-in pages/posts/authors collections with a `createContentCollection` helper
  - Remove the plugin's built-in `pages`, `posts`, and `authors` collections, along with the `pagesOverrides`, `postsOverrides`, and `authorsOverrides` config options
  - Add `createContentCollection`, exported from `@mobilizehub/payload-plugin/collections`, so consumers can define their own content collections (e.g. pages, posts) with the same status/settings/content tab structure used by the plugin's petitions and forms collections

## 0.10.0

### Minor Changes

- 5feff4a: feat: add posts and authors collections
  - Add a `posts` collection for publishing articles and updates, with status, name, slug, publishedAt, headline, author, and rich text content
  - Add an `authors` collection so posts can share the same author
  - Add `postsOverrides` and `authorsOverrides` configuration options

## 0.9.0

### Minor Changes

- 7c62fd4: feat: export field creators (name, publishedAt, slug, status) via `@mobilizehub/payload-plugin/fields`

  Added a new `./fields` export path that exposes `createNameField`, `createPublishedAtField`, `createSlugField`, and `createStatusField`. This allows users to reuse the same field definitions when building their own collections.

## 0.8.0

### Minor Changes

- b517b68: feat: add petition and petition signatures collections with signing endpoint
  - Add petitions collection for creating and managing petitions with target, ask, and signature goals
  - Add petition signatures collection to track petition signers
  - Add public `POST /api/petitions.createSignature` endpoint for frontend petition signing
  - Add `processPetitionSignature` beforeChange hook to create/update contacts and apply petition tags
  - Add `sendAutoresponse` afterChange hook to send automatic confirmation emails when enabled
  - Add `signPetition` React utility with `onRedirect` and `onMessage` callbacks
  - Export `signPetition` from `@mobilizehub/payload-plugin/react`
  - Add `petitionsOverrides` and `petitionSignaturesOverrides` configuration options

## 0.7.0

### Minor Changes

- cdf8ec7: Add `countries` array export via new `@mobilizehub/payload-plugin/helpers` entry point for use in frontend country select inputs

## 0.6.2

### Patch Changes

- 348d4c0: fix: only include Idempotency-Key header when a key is provided in Resend adapter

  Previously, the Resend adapter would send an empty string as the `Idempotency-Key` header when no key was provided, causing 500 errors from the Resend API. The header is now only included when a valid idempotency key is provided.

## 0.6.1

### Patch Changes

- 30c599b: Fix Resend email adapter idempotency key header handling

## 0.6.0

### Minor Changes

- 4d3107e: feat: add form submission endpoint, hook, and React utility
  - Add public `POST /api/forms.createSubmission` endpoint for frontend form submissions
  - Add `processFormSubmission` beforeChange hook to create/update contacts and apply form tags
  - Add `sendAutoresponse` afterChange hook to send automatic confirmation emails when enabled
  - Add `submitForm` React utility with `onRedirect` and `onMessage` callbacks
  - Export `submitForm` from `@mobilizehub/payload-plugin/react`

## 0.5.3

### Patch Changes

- 7f7e4a4: Fix pages blocks override being incorrectly spread into collection config

## 0.5.2

### Patch Changes

- 280b8af: Fix bug where collection overrides were being overwritten instead of merged. Changed assignment operator (`=`) to logical OR (`||`) in spread operators for `formSubmissionsOverrides`, `formsOverrides`, and `pagesOverrides`. This ensures user-provided hooks, access rules, and other configuration are properly applied.

## 0.5.1

### Patch Changes

- 6e865c2: Improve contact fields filterOptions to use Set for better duplicate detection and add validation ensuring email field is required
- 055aec0: Update Payload dependencies to v3.70.0

## 0.5.0

### Minor Changes

- 4766c32: Add webhook endpoint for email providers at `/webhooks/email`. This endpoint receives webhook events from email providers (e.g., Resend) and delegates processing to the configured email adapter's webhookHandler.

### Patch Changes

- 9f71271: Fix emailQueueName config option not being used in sendBroadcastsTask

## 0.4.1

### Patch Changes

- fa1ed3d: Fix email collection status field default value from 'draft' to 'queued' to match available options.

## 0.4.0

### Minor Changes

- 6e8e428: Add forms and form submissions collections with contact integration
  - Added forms collection for creating and managing forms
  - Added form submissions collection to track form responses
  - Enabled form submissions relationship field in contacts collection
  - Added formsOverrides and formSubmissionsOverrides configuration options

## 0.3.2

### Patch Changes

- ac4c371: fix: add pages collection to plugin exports

## 0.3.1

### Patch Changes

- a160cfb: Update README with comprehensive documentation including features, installation, development setup, and project details

## 0.3.0

### Minor Changes

- 7681c6b: Add pages collection with customizable blocks and fields

## 0.2.0

### Minor Changes

- 8eab80b: Add broadcast email system
  - Add broadcasts collection for managing email campaigns
  - Add emails collection for tracking sent emails with delivery status
  - Add unsubscribe tokens collection for email opt-out management
  - Add Resend email adapter for sending emails
  - Add API endpoints for sending broadcasts and handling unsubscribes
  - Add background tasks for batch email sending
  - Add React hooks and UI components for broadcast management
  - Add email activity tracking and metrics display

## 0.1.0

### Minor Changes

- 4dd4511: Add contacts and tags collections with authentication

  This release introduces two new collections to the Mobilizehub plugin:
  - **Contacts Collection**: A comprehensive contact management system with fields for email, name, phone, address, and opt-in preferences for email and SMS communication. Includes support for tagging contacts and country selection with all ISO countries.
  - **Tags Collection**: A simple tagging system to organize and categorize contacts.

  Both collections are protected with authenticated access control and support customization through plugin configuration options (contactsOverrides and tagsOverrides).

  Breaking changes: None - this is an additive change that doesn't affect existing functionality.

## 0.0.1

### Patch Changes

- 561acfe: Strip example code to create base plugin structure. Removes boilerplate dashboard components, custom endpoints, and plugin collection. Simplifies plugin to minimal configuration ready for actual implementation.
