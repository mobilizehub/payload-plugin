---
'@mobilizehub/payload-plugin': minor
---

Action pages get a Settings tab for how the action works, ahead of the Form tab: a donation's currency, amounts, frequencies and membership, a letter's recipient email and whether senders can edit it, and every action's tags. The autoresponse moves to its own Autoresponse tab after the Form tab. A donation's payments are listed on a Transactions tab.

Broadcasts get a Settings tab for the from name, reply to and recipients, which were in the sidebar. A contact's Stripe customer and a donation's Stripe product are in the sidebar. An action's tags and membership are labelled "Tag contacts with" and "Give membership", and a letter's target and email are labelled "Recipient name" and "Recipient email". Field descriptions are removed. Field names are unchanged, but `fields` overrides receive the new layout in `defaultFields`.
