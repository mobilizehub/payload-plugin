---
'@mobilizehub/payload-plugin': minor
---

Support Payload 4, with breaking changes. Stay on 0.14.x for Payload 3.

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
