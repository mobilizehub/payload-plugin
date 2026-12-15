---
'@mobilizehub/payload-plugin': minor
---

Remove localization from plugin fields. The admin no longer shows a locale label (such as "English") next to these fields when the project has Payload localization turned on.

The affected fields are:

- Broadcasts: reply to, subject, preview text and content.
- Forms, petitions and letters: legend and submit button label.
- Autoresponses: reply to, subject, preview text and content.
- Confirmation message.

**Migration:** only projects that have Payload `localization` configured are affected. In those projects the fields move from the `*_locales` tables back onto their parent tables, so generate and run a migration (`payload migrate:create`) and copy the existing default-locale values across before deploying. Projects without localization have no schema change.
