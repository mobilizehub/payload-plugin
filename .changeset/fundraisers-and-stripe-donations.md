---
'@mobilizehub/payload-plugin': minor
---

Take donations through Stripe with fundraisers.

- **Fundraisers** are action pages with a currency, suggested amounts, a minimum and the frequencies they offer: one-off, monthly or yearly. Contacts pay on your page with Stripe's Payment Element.
- **Transactions** record each payment Stripe confirms, along with renewals, refunds made in the Stripe Dashboard, and recurring donations that lapse or are cancelled. Recording a payment creates or updates the contact, and applies the fundraiser's tags and autoresponse.
- **`FundraiserProvider` and `useFundraiser`** from `@mobilizehub/payload-plugin/stripe` give you a headless donation form.

Payments are off until you set `payments` and install `stripe`, `@stripe/stripe-js` and `@stripe/react-stripe-js`. Then add the webhook endpoint in the Stripe Dashboard. See **Payments** in the README.
