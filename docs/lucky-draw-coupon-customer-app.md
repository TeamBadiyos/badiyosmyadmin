# Winner coupons: Customer App follow-up

## Implemented in Command Center and shared database

- Each list has independent winner eligibility; leaderboard generation selects the actual rank, not the next non-draw-winner.
- First publish fixes the 30-day expiry. Latest edits reconcile awards under a campaign lock. Unused replaced coupons are deactivated; used coupons are unchanged. Returning an unused prize to the original person reuses the same coupon without extending expiry.
- `lucky_draw_coupon_awards` records one award per campaign/prize/person. The existing `coupons`, `customer_coupons`, `coupon_phone_grants`, reservation, tax and booking paths remain authoritative.
- Award coupons use `free_minutes=60`, category `home-cleaning`, minimum duration 120 minutes, personal targeting and one total/per-user use. Discount is `round(net booking price * 60 / duration_minutes, 2)`. Travel is outside the discount. Existing finalization computes GST on net price after discount and retains existing total rounding.
- Offline claiming preserves the first-publish expiry and uses the existing phone-grant conversion. Customer token registration queues their notification when a device is available.
- Push uses the existing configured Customer App sender (`send-push-notification` functionality, now served by `/api/public/push/send`). Title/body exactly match the uploaded specification; `data.route="coupons"`. Request IDs prevent resending. Only a positive sender `sent` result marks Sent; queued, failed or ambiguous delivery stays Pending. Hourly confirmation (24 checks/day) persists successful responses and History before response retention expires. No test notifications were sent.
- Super Admin publish and status checks remain staff-validated. Customers can read their own award history through `app_lucky_draw_coupons()`; private issuing and notification functions are revoked from clients. New migrations introduce no security-linter warnings; pre-existing warnings are unchanged.

## Separate Customer App changes still required

The inspected Badiyos User snapshot is read-only from this project.

1. Add a Coupons account view using existing `fetchMyCoupons()` for available normal coupons, and `app_lucky_draw_coupons()` for prize history (Issued / Used / Expired / Cancelled). Do not change the normal coupon list or checkout eligibility. The current `my_coupons()` hides expired coupons, so do not widen that checkout-facing RPC merely to display history.
2. Handle push `data.route === "coupons"` in `src/routes/index.tsx`, opening the Coupons view directly. Currently `offers` opens Rewards, and `coupons` has no handler.
3. Call existing `my_coupon_claim_phone_grants` after sign-in as well as when opening Coupons; token registration and user phone registration already drive the trusted server-side claim/send path.
4. Verify on a real signed-in winner: publish → personal coupon → two-hour checkout → used status; repeat with an offline signup, expired coupon, and notification tap.

## Verification

- Four frontend eligibility tests passed.
- Rolled-back SQL checks passed for independent rank/list uniqueness, publish issuance, 60-minute discount at 120/180 minutes, service/account restrictions, 30-day expiry, offline claiming, duplicate publish, replacement cancellation, used protection, History and unchanged wallet/referral/ticket counts.
- A second rolled-back suite passed for actual finalization/guard triggers: ₹289/120 minutes discounts ₹144.50; 18% GST on the remaining ₹144.50, plus ₹50 travel/₹9 travel GST, gives ₹230 with existing rounding. It rejects incorrect or cancelled reserved discounts. Exact notification content, device-event queuing, single request, simulated Sent confirmation and owner/staff account access passed.
- No persistent test campaign, award or fake device remained. The preview's protected page still redirects to sign-in, and the preview build is error-free.
- Signed-in Command Center/Customer App screens and physical push receipt remain unverified: the external Supabase project cannot mint a browser session here.