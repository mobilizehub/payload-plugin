# MobilizeHub Payload Plugin

A comprehensive email advocacy and contact management plugin for [Payload CMS](https://payloadcms.com). Build powerful advocacy campaigns, manage contacts, send targeted email broadcasts, and track engagement—all within your Payload admin.

[![npm version](https://img.shields.io/npm/v/@mobilizehub/payload-plugin.svg)](https://www.npmjs.com/package/@mobilizehub/payload-plugin)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> **Alpha Release**: This plugin is currently in alpha. Expect breaking changes between releases until we reach a stable 1.0 version.

## Features

- Contact database with tag-based segmentation and opt-in management
- Email broadcast campaigns with draft-to-sent workflow and audience targeting
- Forms and form submissions for collecting and managing user responses
- Letter campaigns that email a contact's letter to a named target, with an editable body
- Background task processing for scalable email delivery
- Webhook integration for delivery status tracking (delivered, bounced, opened, clicked)
- Secure unsubscribe tokens with HMAC-SHA256 signing
- Pluggable email adapter system with built-in Resend support
- `createContentCollection` helper for defining your own content collections with a consistent status/settings/content structure

## Installation

```bash
npm install @mobilizehub/payload-plugin
# or
yarn add @mobilizehub/payload-plugin
# or
pnpm add @mobilizehub/payload-plugin
```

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

### Testing

```bash
# Run all tests
pnpm test

# Run integration tests
pnpm test:int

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

| Dependency                     | Version                   | Notes                                                                                   |
| ------------------------------ | ------------------------- | --------------------------------------------------------------------------------------- |
| `payload`                      | `^4.0.0-beta.14`          | Peer dependency.                                                                        |
| Node.js                        | `^24.22.3 \|\| >=26.13.1` | Payload 4's minimum.                                                                    |
| `@payloadcms/richtext-lexical` | Same version as `payload` | Broadcast and autoresponse content is Lexical rich text, converted to HTML for sending. |
| `@payloadcms/ui`               | Same version as `payload` | Used by the plugin's admin components. Installed with `@payloadcms/next`.               |
| `next`                         | `>=16.4.5 <17`            | Required by Payload 4's admin.                                                          |
| `react`, `react-dom`           | `^19.3.1`                 | Required by Payload 4.                                                                  |
| `typescript`                   | `>=6.0.3`                 | If you use TypeScript. Payload 4's generated types need 6.0.3 or later.                 |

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
