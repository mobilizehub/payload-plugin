---
'@mobilizehub/payload-plugin': patch
---

Tidy the admin edit screens and make labels consistent across the plugin.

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
