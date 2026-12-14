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
