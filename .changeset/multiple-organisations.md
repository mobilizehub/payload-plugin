---
'@mobilizehub/payload-plugin': minor
---

Run several organisations from one install with the new `tenants` option.

- **With `tenants` on**, slugs and tag names are unique within each organisation, contacts belong to one organisation, and submissions, donations, broadcasts and emails are scoped to the organisation of the document they came from.
- **`mobilizehubTenantCollections`** from `@mobilizehub/payload-plugin/helpers` lists the plugin's collections for `@payloadcms/plugin-multi-tenant`, which provides the tenant field, admin selector and access control.
- **`createContentCollection`** takes a `tenantField` option, so your own collections' slugs can be unique per organisation too.

See **Multiple organisations** in the README.
