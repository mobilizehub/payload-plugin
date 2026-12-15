---
'@mobilizehub/payload-plugin': minor
---

Make the plugin's collections behave more consistently.

- **Contacts** now list petition signatures and letters sent on the Submissions tab, alongside form submissions. Each list only appears when that feature is turned on.
- **Content collections** (forms, petitions, letters and anything built with `createContentCollection`) are only publicly readable when published. Drafts can still be read by logged-in users. Pass `overrides.access.read` to change this.
- **Broadcasts** can only be deleted while they're drafts, the same rule as editing.
- **Tags** now show in the admin nav by default (set `tagsOverrides.admin.hidden: true` to hide them), and tag names must be unique.
- **Letters**: the target email is marked as required, matching its validation.
- Clearer, consistent field descriptions on petitions, letters, broadcasts and contacts.

**Migration:** tag names get a unique index. Before running the migration (`payload migrate:create`), rename or merge any tags that share a name, or the migration will fail.
