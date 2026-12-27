---
'@mobilizehub/payload-plugin': minor
---

Rename fundraisers to donations. A donation takes one-off payments and monthly or yearly subscriptions, following Stripe's terms. This is a breaking change:

- The `fundraisers` collection is now `donations`: `payments.fundraisers` is `payments.donations`, `fundraisersOverrides` is `donationsOverrides`, and a transaction's `fundraiser` field is `donation`.
- A donation's `donations` join field is now `transactions`.
- The endpoint `POST /api/fundraisers.createDonation` is now `POST /api/donations.createPayment`, and takes `donationId` in place of `fundraiserId`.
- `FundraiserProvider`, `useFundraiser`, `FundraiserProviderProps` and `FundraiserContextValue` are now `DonationProvider`, `useDonation`, `DonationProviderProps` and `DonationContextValue`, and the provider takes a `donation` prop. `createDonation`, `CreatedDonation`, `DonationArgs` and `DonationStatus` are now `createPayment`, `CreatedPayment`, `PaymentArgs` and `PaymentStatus`. `FundraiserDetails` is now `DonationDetails`.
- The Stripe metadata key `mobilizehub_fundraiser` is now `mobilizehub_donation`. Payments and subscriptions started before upgrading aren't recorded, including renewals of existing monthly and yearly subscriptions, unless you rename the key on those subscriptions in Stripe.
