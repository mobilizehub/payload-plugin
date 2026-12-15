---
'@mobilizehub/payload-plugin': minor
---

Broadcast name is now required, like the name on forms, petitions, letters, tags and content collections.

**Migration:** the `name` column on broadcasts becomes `NOT NULL`. Before running the migration (`payload migrate:create`), give a name to any existing broadcast that has none, or the migration will fail.
