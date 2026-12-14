---
'@mobilizehub/payload-plugin': minor
---

Upgrade to Payload 4.

**Breaking:** the plugin now requires `payload@^4.0.0-beta.14` and Node `^24.22.3 || >=26.13.1`. Payload 3 is no longer supported; stay on 0.14.x for Payload 3.

Payload 4 checks access control on Local API calls by default, which broke everything the plugin does without a logged-in user. Every internal call now passes `overrideAccess: true`, and passes `req` where one exists so nested writes share the request's transaction. Your collections' access rules haven't changed. This fixes, on Payload 4:

- Form submissions, petition signatures and letter submissions not creating or tagging contacts
- Autoresponses and letters not being sent
- Broadcasts not sending: the `send-broadcasts` and `send-email` jobs, including queuing the `send-email` jobs
- Unsubscribe links failing
- Resend delivery webhooks not updating email status
- The broadcast metrics card failing to load

Security and correctness fixes, which also affected Payload 3:

- **Security:** logged-out requests could edit draft broadcasts through the REST and GraphQL APIs. Editing a draft now requires a logged-in user.
- Renaming a collection with `*Overrides.slug` now works throughout the plugin: relationships, joins, endpoints, jobs, the metrics card and the Resend webhook handler. Previously many of them still used the default slugs.
- A custom `beforeChange` hook in `emailsOverrides.hooks` no longer removes the hook that keeps an email's status in sync with its activity.
- `admin.hidden: false` is now respected on the tags, form submissions, petition signatures and letter submissions collections, which were always hidden.
- The `slug` field is now generated from `name` when it's left blank. It used to read a nonexistent `title` field, after validation had already rejected the empty slug.
- When a submission is saved but creating or tagging its contact fails, the log now says which step failed and which collections were involved.

**Breaking:** email adapters' `webhookHandler` now receives a required second argument, `{ emailsSlug }`, with the emails collection's slug. Adapters that update email documents must use it instead of `'emails'`.

Forms, petitions and letters now share one implementation, so each fix above applies to all three. Other changes:

- **Breaking:** redirects are URL-only. The `type` (internal link or custom URL) and `reference` fields are removed from forms, petitions and letters, and their columns are dropped. Before upgrading, re-enter any redirect that points at a document as a URL. Redirect URLs must be a site path, such as `/thank-you`, or an `http(s)` URL. A custom URL also no longer needs a reference set before it's used.
- **Breaking:** `createContentCollection` has a new layout. `name` is a top-level field, and `status`, `slug` and `publishedAt` are in the sidebar, replacing the Settings tab. It takes new `sidebarFields`, `tabs`, `labels` and `hierarchy` (off by default) options. The database schema doesn't change.
- New `petitions: false` and `letters: false` options leave out those collections and their endpoints.
- `beforeChange` and `afterChange` hooks in `petitionSignaturesOverrides` and `letterSubmissionsOverrides` no longer replace the plugin's hooks. Replacing them stopped contacts being created and tagged, autoresponses being sent and letters being delivered.
- Autoresponses now use their reply-to address. It was passed to the template but never to the email adapter.
- The public submission endpoints no longer include internal error messages in 500 responses. The details are still logged.
- The send test email drawer now shows why a send failed. It read a `message` field the endpoint never returns.

Unsubscribing and autoresponses:

- Unsubscribe links no longer expire. They stopped working 30 days after sending, which anti-spam laws don't allow; the signature still prevents forged links. The unsubscribe tokens collection's `expiresAt` field is removed.
- Unsubscribing finds the contact through the email's `contact` relationship instead of the address the email was sent to, so it still works after the contact changes their address.
- Each opt-out is recorded on the email as `unsubscribed` activity, which sets its status to `unsubscribed`. The broadcast metrics card's Unsubscribed count now reflects this; it was always 0.
- **Breaking:** form, petition and letter autoresponses are now sent by a `send-autoresponse` job on the `send-emails` queue (or `broadcastConfig.emailQueueName`), not during the request. They're retried if sending fails. Your config must run that queue, as it already must for broadcasts.
- Broadcasts work with UUID IDs (`idType: 'uuid'`). The send-broadcasts job, the send-email job, the test-email endpoint and the metrics card accept string IDs. **Breaking:** the broadcast's `meta.lastProcessedContactId` field changes from a number to text, and starts empty instead of `0`.
