# Booking and communications batch — development only

Do not merge, deploy, set production flags, migrate production, or send real customer messages as part of this batch.

## Added on this branch
- Admin new customer SMS uses existing Twilio tracking, registered account search, exact recipient revalidation, consent and suppression checks, and admin permission confirmation. Existing `SASKHANDY_SMS_UPGRADE` flag is required.
- `SASKHANDY_BOOKING_CONTACT=1` (default off) permits voluntary contact sharing in the selected quote thread only: in-progress job, matching accepted quote, one matching pending/held payment, Stripe intent reference and recorded payment confirmation. Missing/legacy evidence fails closed; no live Stripe call in chat. Obvious off-platform payment language remains restricted. Client prompts explain the next action and offer phone/address drafting shortcuts. No automatic disclosure of profile phone numbers, no separate address table. Chat stays in history; later cancellation cannot retract information already delivered. Filters are heuristic and cannot detect every address, split number or evasive phrase. Review privacy/retention before enabling.
- Selected quote thread access tightened: another bidder cannot opt into general job messages. Job chat masked for Clarity, in addition to existing route exclusions.
- Admin booking attention query and panel, behind the new flag: open quotes older than 24 hours, accepted quotes awaiting payment for 24 hours, and confirmed appointments ended at least 24 hours ago with jobs still in progress. Read-only signals, capped at 25 per reason, not claims of a missed visit. Appointment checks require the existing appointment feature flag/table.
- Clearer homeowner copy distinguishes agreement in chat from formal acceptance and secure payment.

## Existing functionality retained
- Atomic quote acceptance/payment record and Stripe reconciliation.
- Appointment proposal/acceptance, rescheduling, overlap prevention and in-app reminders.
- Existing email/SMS communication workers cover quote/payment reminders, 24-hour confirmed appointment reminders, referral follow-ups and post-completion review emails. These are not newly implemented, and their current live flag configuration and delivery are not established by source review.
- Referral inspection tracking is already available in referral workflow. A dedicated marketplace pre-payment inspection consent/scheduling flow, structured address vault, message-response SLA, and additional completion follow-up are separate remaining work. Do not treat a scheduled inspection as payment or a booking.

## Before release
Run full type check/build and isolated integration tests, including newly added contact permission and SMS denial scenarios. Test real UI on desktop/mobile with synthetic accounts and Stripe test mode. Verify confirmed payment notifications exist for each legitimate checkout path and that unrelated bidders cannot read private contact information through any endpoint or message preview. Audit race conditions around assignment/refund, legacy evidence and address heuristics, Clarity/GA4 masking and contact-history retention. Test provider acceptance/delivery and STOP using controlled test numbers only. Check existing migrations and communication start date on the intended target; no new schema migration is introduced here. Do not enable the flag or send a historical backlog automatically. Keep production unchanged until explicit release authorization.
