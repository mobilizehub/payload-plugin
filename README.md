# MobilizeHub Payload Plugin

A comprehensive email advocacy and contact management plugin for [Payload CMS](https://payloadcms.com). Build powerful advocacy campaigns, manage contacts, send targeted email broadcasts, and track engagement—all within your Payload admin.

[![npm version](https://img.shields.io/npm/v/@mobilizehub/payload-plugin.svg)](https://www.npmjs.com/package/@mobilizehub/payload-plugin)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> **Alpha Release**: This plugin is currently in alpha. Expect breaking changes between releases until we reach a stable 1.0 version.

## Features

- Contact database with tag-based segmentation and opt-in management
- Email broadcast campaigns with draft-to-sent workflow and audience targeting
- Forms and form submissions for collecting and managing user responses
- Petitions with signature goals
- Letter campaigns that email a contact's letter to a named target, with an editable body
- Fundraisers that take one-off, monthly and yearly donations through Stripe, with a transactions ledger
- Background task processing for scalable email delivery
- Webhook integration for delivery status tracking (delivered, bounced, opened, clicked)
- Secure unsubscribe tokens with HMAC-SHA256 signing
- Pluggable email adapter system with built-in Resend support
- `createContentCollection` helper for defining your own content collections with the same layout as the plugin's: `name` at the top, `status`, `slug` and `publishedAt` in the sidebar, then a Content tab

## Installation

```bash
npm install @mobilizehub/payload-plugin
# or
yarn add @mobilizehub/payload-plugin
# or
pnpm add @mobilizehub/payload-plugin
```

## Background jobs

The plugin sends email from Payload jobs, so your config must run its two queues:

| Queue             | Runs                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `send-broadcasts` | Starts due scheduled broadcasts, and splits a sending broadcast into one `send-email` job per contact |
| `send-emails`     | Sends each broadcast email, and each form, petition or letter autoresponse                            |

```ts
export default buildConfig({
  jobs: {
    autoRun: [
      { cron: '* * * * *', queue: 'send-broadcasts' },
      { cron: '* * * * *', queue: 'send-emails' },
    ],
  },
})
```

`broadcastConfig.broadcastQueueName` and `broadcastConfig.emailQueueName` rename the queues. On
serverless hosts, where `autoRun` can't run, call Payload's jobs endpoint from a scheduler instead.

Letters to targets are still sent while the request runs, not from a job.

## Sending broadcasts

From a draft broadcast, **Send** shows how many opted-in contacts it will reach, and sends it now or
schedules it. A scheduled broadcast starts on the first `send-broadcasts` run after its time, so
schedules are as precise as that queue's cron. **Unschedule** returns it to draft, and **Cancel
sending** stops a sending broadcast; emails already sent stay sent. **Test** sends one copy to an
address, and the **Preview** tab renders it with your email template as you edit.

## Turning off petitions and letters

Forms are always on. Petitions and letters can each be turned off:

```ts
mobilizehubPlugin({
  petitions: false,
  letters: false,
})
```

This leaves out their collections, submission collections and endpoints. With letters off, the
emails collection has no `letterSubmission` field.

## Confirmation redirects

After a contact submits a form, signs a petition or sends a letter, they see either the action's
confirmation message or a redirect. A redirect is a URL: a path on your site, such as `/thank-you`,
or a full `http://` or `https://` URL. The endpoint returns it unchanged as
`confirmation.redirect`.

## Payments

Fundraisers take donations through Stripe. They're one-off, monthly or yearly, and paid on your
page with Stripe's Payment Element. Payments are off until you set `payments`. Install the Stripe
packages first:

```bash
pnpm add stripe @stripe/stripe-js @stripe/react-stripe-js
```

```ts
mobilizehubPlugin({
  payments: {
    currencies: [{ code: 'NZD', decimals: 2 }],
    stripe: {
      secretKey: process.env.STRIPE_SECRET_KEY!,
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    },
  },
})
```

`defaultCurrency` picks the currency new fundraisers start with (the first by default), and
`fundraisers: false` leaves out fundraisers while keeping the transactions ledger. A plain Stripe
account works: the plugin creates the customers, products and subscriptions it needs.

### The webhook

Nothing is saved in Payload until Stripe confirms a payment, so the webhook is required. Add an
endpoint in the Stripe Dashboard (**Developers → Webhooks**) pointing to
`https://your-site.com/api/webhooks/stripe`, with these events:

- `payment_intent.succeeded`: one-off donations
- `invoice.paid`: the first payment and renewals of monthly and yearly donations
- `charge.refunded`: refunds made in the Stripe Dashboard
- `customer.subscription.updated` and `customer.subscription.deleted`: recurring donations that
  lapse or are cancelled

Set `webhookSecret` to the endpoint's signing secret. Locally, forward events with the Stripe CLI
and use the secret it prints:

```bash
stripe listen \
  --events payment_intent.succeeded,charge.refunded,invoice.paid,customer.subscription.updated,customer.subscription.deleted \
  --forward-to localhost:3000/api/webhooks/stripe
```

When a payment is recorded, the plugin creates or updates the contact, writes a transaction, and
applies the fundraiser's tags and autoresponse. Refunds and cancellations are made in the Stripe
Dashboard; donors can't cancel a recurring donation themselves.

### The donation form

The plugin draws no markup. `FundraiserProvider` wraps Stripe Elements, and `useFundraiser` gives you
the amount, frequency, status and a `donate` function. Render the `PaymentElement` and your own
fields inside it:

```tsx
'use client'

import { PaymentElement } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { FundraiserProvider, useFundraiser } from '@mobilizehub/payload-plugin/stripe'
import { useState } from 'react'

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)

export function Donate({ fundraiser }) {
  return (
    <FundraiserProvider fundraiser={fundraiser} stripe={stripePromise}>
      <DonateForm />
    </FundraiserProvider>
  )
}

function DonateForm() {
  const { donate, error, status } = useFundraiser()
  const [email, setEmail] = useState('')

  if (status === 'succeeded') return <p>Thank you!</p>

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void donate({ email })
      }}
    >
      {/* amount and frequency buttons with setAmount and setFrequency */}
      <input onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
      <PaymentElement />
      {error && <p role="alert">{error}</p>}
      <button disabled={status === 'submitting'}>Give</button>
    </form>
  )
}
```

`donate` calls `POST /api/fundraisers.createDonation` and confirms the payment on the page. Pass the
published fundraiser document as `fundraiser`. `dev/app/(app)/_components/DonateForm.tsx` is a full
example.

## Multiple organisations

One install and database can serve several organisations (tenants), for example at
`example.com/<org-slug>/petitions/<petition-slug>`.

Turn on `tenants`, then add [`@payloadcms/plugin-multi-tenant`](https://payloadcms.com/docs/plugins/multi-tenant)
after this plugin. It adds the `tenant` field, the tenant selector in the admin, and limits each
user to their own organisations. `mobilizehubTenantCollections` lists this plugin's collections for
it:

```ts
import { multiTenantPlugin } from '@payloadcms/plugin-multi-tenant'
import { mobilizehubPlugin } from '@mobilizehub/payload-plugin'
import { mobilizehubTenantCollections } from '@mobilizehub/payload-plugin/helpers'

const mobilizehubConfig = { email, tenants: true /* , ... */ }

export default buildConfig({
  collections: [
    { slug: 'tenants', fields: [{ name: 'name', type: 'text' }, { name: 'slug', type: 'text' }] },
    // ...
  ],
  plugins: [
    mobilizehubPlugin(mobilizehubConfig),
    multiTenantPlugin({
      collections: { ...mobilizehubTenantCollections(mobilizehubConfig), pages: {} },
    }),
  ],
})
```

With `tenants` on:

- **Slugs and tag names** are unique within each organisation rather than across the database, so
  two organisations can both have a petition at `save-the-park`. `createContentCollection` takes a
  `tenantField` option to do the same for your own collections.
- **Contacts** belong to one organisation. The same email in two organisations is two contacts, and
  each organisation's actions, donations and broadcasts only touch its own.
- **Submissions, donations and emails** take their organisation from the petition, form, letter,
  fundraiser or broadcast they belong to, never from the request.
- **Broadcasts** only go to their organisation's contacts, and the broadcast endpoints respect the
  logged-in user's access, so nobody can send another organisation's broadcast.
- **Payments** still go to one Stripe account. Each donation is recorded against its fundraiser's
  organisation.

Your frontend routes by organisation: find the tenant from the URL, then look documents up within
it.

```ts
// app/[org]/petitions/[slug]/page.tsx
const {
  docs: [tenant],
} = await payload.find({
  collection: 'tenants',
  overrideAccess: true, // the multi-tenant plugin keeps tenants private
  where: { slug: { equals: org } },
})

const {
  docs: [petition],
} = await payload.find({
  collection: 'petitions',
  where: { and: [{ tenant: { equals: tenant.id } }, { slug: { equals: slug } }] },
})
```

The plugin's endpoints are unchanged: they take the document's ID, and the organisation comes from
the document. `dev-tenants/` is a full example.

If you use your own tenancy setup instead of `@payloadcms/plugin-multi-tenant`, give each listed
collection a relationship field to your tenants collection, named `tenant` or set with
`tenants: { field: '...' }`.

## Overriding the emails collection

`emailsOverrides.fields` replaces the whole field set, so any override must keep the fields the
send-email task depends on:

| Field                | Type            | Purpose                                                                                               |
| -------------------- | --------------- | ----------------------------------------------------------------------------------------------------- |
| `idempotencyKey`     | `text` (unique) | The key sent to the provider. Generated once per email row so retries replay rather than double-send. |
| `unsubscribeTokenId` | `text`          | Lets a resumed send rebuild the same unsubscribe token instead of minting a new one.                  |
| `replyTo`            | `text`          | The broadcast's reply-to, captured at send time so every retry sends an identical payload.            |

The emails collection also declares a unique compound index on `(broadcast, contact)`, which is what
guarantees one email per contact per broadcast even when two workers race on the same job.

```ts
mobilizehubPlugin({
  emailsOverrides: {
    fields: ({ defaultFields }) => [...defaultFields, myExtraField],
  },
})
```

Extending `defaultFields` is the safe pattern. If you build the list from scratch, copy all three
fields across verbatim.

### Preview text

`previewText` is not a provider field — it reaches the inbox as a preheader inside the HTML. The
plugin passes it to your `render` function; emit it there if you want it:

```ts
render: ({ html, previewText }) =>
  `<div style="display:none;max-height:0;overflow:hidden">${previewText ?? ''}</div>${html}`
```

## Development

### Setup

```bash
# Clone the repository
git clone https://github.com/mobilizehub/payload-plugin.git
cd payload-plugin

# Use the pinned Node version (24.22.3)
nvm use

# Install dependencies
pnpm install

# Create environment file
cp dev/.env.example dev/.env
# Edit dev/.env: set PAYLOAD_SECRET, DEFAULT_FROM_ADDRESS and DEFAULT_FROM_NAME

# Start development server
pnpm dev
```

`dev/` is a standard single-organisation site. `dev-tenants/` is the same plugin with `tenants`
on: two organisations at `/forest-friends` and `/river-keepers`, each with a `save-the-park`
petition. Start it on port 3001 with `pnpm dev:tenants`. It records emails rather than sending
them, so it only needs a `.env` for payments: copy `dev-tenants/.env.example` to
`dev-tenants/.env` and set the Stripe keys. Log in as `dev@mobilizehub.com` (every organisation), or
`forest@mobilizehub.com` or `river@mobilizehub.com` (one each), all with the password `test`.

### Testing

```bash
# Run all tests
pnpm test

# Run integration tests (both dev apps)
pnpm test:int

# Run one app's integration tests
pnpm test:int --project dev-tenants

# Run E2E tests
pnpm test:e2e
```

### Building

```bash
# Build the plugin
pnpm build
```

## Requirements

The plugin targets **Payload 4**. For Payload 3, use the last 0.14.x release.

Like Payload's own plugins, the plugin declares the packages it shares with your app as peer
dependencies, so your app provides one copy of each:

| Peer dependency                | Version          | Notes                                                                                   |
| ------------------------------ | ---------------- | --------------------------------------------------------------------------------------- |
| `payload`                      | `^4.0.0-beta.14` |                                                                                         |
| `@payloadcms/richtext-lexical` | `^4.0.0-beta.14` | Broadcast and autoresponse content is Lexical rich text, converted to HTML for sending. |
| `@payloadcms/ui`               | `^4.0.0-beta.14` | Used by the plugin's admin components. Installed with `@payloadcms/next`.               |
| `react`, `react-dom`           | `^19.3.1`        |                                                                                         |

Payload 4 sets the rest: Node `^24.22.3 || >=26.13.1`, `next` `>=16.4.5 <17`, and TypeScript 6.0.3
or later if you use TypeScript.

Install the Payload packages at matching versions, since every `@payloadcms/*` package pins its
`payload` version exactly:

```bash
pnpm add payload@4.0.0-beta.14 @payloadcms/next@4.0.0-beta.14 @payloadcms/richtext-lexical@4.0.0-beta.14 @payloadcms/ui@4.0.0-beta.14
```

The plugin's own runtime dependencies, `zod` and `i18n-iso-countries`, install with it.

### Upgrading from Payload 3

Follow Payload's "3.0 to 4.0" migration guide in its documentation. On an existing SQL database, run
its predefined array and block row-ID migration before the ordinary schema migration. The plugin's collections use blocks (contact fields) and arrays (email activity), so this
applies to every site that uses the plugin.

This release also makes breaking changes to the plugin's own collections:

- **Redirects are URL-only.** Forms, petitions and letters no longer have the `type` (internal link
  or custom URL) and `reference` fields. Before upgrading, re-enter any redirect that points at a
  document as a URL in the `url` field, because the migration drops those columns.
- **`createContentCollection` has a new layout.** `name` is a top-level field, and `status`, `slug`
  and `publishedAt` are in the sidebar; there's no Settings tab. New options: `sidebarFields`,
  `tabs` (shown after Content), `labels` and `hierarchy` (off by default). The database schema
  doesn't change, because tabs don't affect it.

### Development

Working on the plugin itself needs:

- Node.js 24.22.3, pinned in `.nvmrc`. Run `nvm use` in the repo.
- pnpm `^9 || ^10`.
- A `dev/.env` (see [Setup](#setup)). `PAYLOAD_SECRET` signs unsubscribe tokens, and the dev seed
  needs `DEFAULT_FROM_ADDRESS` and `DEFAULT_FROM_NAME` to create its sample broadcast.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT © MobilizeHub

## Support

For issues, questions, or feature requests, please [open an issue](https://github.com/mobilizehub/payload-plugin/issues) on GitHub.

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for version history and release notes.
