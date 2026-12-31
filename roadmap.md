# Roadmap
- [x] Add Clean Home Image/Video controls in existing content, MP4-only 5 MB upload and mandatory poster; 20 rule tests and rollback-only staff save/audit/public-read/other-service-isolation checks passed. Signed-in upload remains unverified without a real staff session.
- [ ] Render Clean Home video in the separate Customer App and verify device playback; blocked by separate-project source access. Contract: docs/clean-home-hero-video.md.
- [x] Reuse shared service statuses for global one-click visibility and Rewards contest OFF; rollback-only customer read/write, staff save, audit and data-preservation checks passed; latest build OK, no new security warnings (existing findings unchanged).
- [ ] Integrate visibility rendering in the separate Customer App and verify signed-in global controls; blocked by missing Customer App source and unavailable user-managed Supabase preview session. Contract: docs/service-visibility-customer-app.md.
- [x] Merge Lucky Draw offline reference entries into Enrolments with search/sort/CSV, blank Type and audited editing; verified 2,112 enrolled / 2,282 entries and rollback-only edit/History/access/account/reward/winner isolation. Signed-in screen verification unavailable because external Supabase cannot mint a browser session; no new security warnings, existing findings unchanged.
- [x] Separate leaderboard/Lucky Draw eligibility; add publish-issued personal free-hour coupons, replacement safety, offline claims, confirmed notification tracking and History.
- [x] Verify coupon/winner rules with two rolled-back SQL suites and four frontend tests, including post-discount GST/travel, single notification queue, simulated confirmation and owner/staff isolation. No test coupons, devices or money persist.
- [ ] Add Customer App Coupons history/Expired labels, direct notification-tap handling and login claim hook; blocked by that project's read-only snapshot. Handoff: docs/lucky-draw-coupon-customer-app.md. Signed-in screens and real phone receipt remain unverified because external Supabase cannot mint a session here.
- [x] Repair expert_matches_group permission failure without exposing protected skill data: reproduced authenticated booking-read denial, replaced only the Solar RLS helper call with equivalent caller-owned approved skills, preserved every function ACL; restricted-role Dashboard/Live Ops reads, availability, dispatch eligibility and Expert/Customer read contracts passed. Signed-in screens remain unverified because external Supabase sessions and separate app access are unavailable.
- [x] Add independent Clean Solar GST at 18%, Active, with existing audited Edit controls; rolled-back checkout isolation/disabled-tax tests passed and other taxes preserved. Signed-in Tax Settings checks unavailable for user-managed Supabase.
- [x] Add Clean Solar using shared bookings: navigation/tabs, system-size prices, independent hourly slots, requirements, city status, Solar skills and operations filters; preserve Home/Auto.
- [x] Apply confirmed Solar formula (5-kW base + ₹59 per extra kW) and editable 70% of net price excluding GST entirely to the expert, with no Area Partner share; snapshot protects historical earnings.
- [x] Confirm Solar GST-exclusive prices and 70% net payout base; all five existing plans and future plans default Solar OFF/0%. Six unit tests and rolled-back checkout/booking/payout/plan checks passed; Coming Soon and Home/Auto preserved. Signed-in Solar screens unavailable with external Supabase.
- [x] Verify Solar rules and Home/Auto regressions: 21 unit tests, rolled-back booking/offer/payout/skill checks, live public quotes and blocked anonymous settings access passed. No lasting test bookings or money entries.
- [ ] Update separate Customer/Expert App screens and online checkout for Solar, then verify signed-in CC/phone flows; blocked by app source access and unavailable external Supabase browser session. Handoff: docs/clean-solar-app-contract.md. Solar starts Coming Soon.
- [x] Add audited courier emergency overrides with mandatory reasons, normal payout/billing paths, stop badges and order filtering; keep Area Partners Clean-only. Four rule tests and rolled-back SQL checks passed.
- [x] Complete the single matching Sushant delivery 893B649C: Completed, drop completed, ₹21 normal payout exactly once, ₹31.50 bill unchanged, override audited.
- [ ] Verify all override controls signed in and customer Delivered screen on phone; blocked by external Supabase without browser session and separate Customer App access.
- [x] Make gifting delivery rules route-only: no QR/OTP/proof/geofence, assigned-rider sequential completion, unchanged fares/payout code; rolled-back multi-drop and ordinary-trip regression checks passed.
- [ ] Remove gifting scan/OTP/photo screens in the separate Expert App and verify on a rider phone; blocked by that app's source/access here. Handoff: docs/expert-app-gifting-route-only.md.
- [x] Repair staff post-pickup cancellation rule; isolated SQL tests passed, EFAF76D2 verified Cancelled with audit record, existing refund preserved and other rider delivery untouched.
- [x] Check admin new-order WhatsApp dispatch after migration: secret already restored, no pending/failed alerts, recent real orders marked sent; delay/cancellation alerts remain off. Actual phone receipt unverified.
- [x] Restore single-flight expired-login recovery without changing connection settings; six tests and simulated browser recovery/login redirect passed. Real-account expiry check unavailable for external Supabase.
- [x] Add audited Super Admin Edit/Delete options for manual adjustments; rolled-back balance, date, provenance, stale-edit, payout protection and permission tests passed.
- [ ] Verify adjustment Edit/Delete through signed-in CC; blocked by external Supabase without an available authenticated session.
- [x] Add manual payout debit/credit adjustment dates with separate audit time; date tests and SQL accounting checks passed.
- [ ] Verify posting a dated adjustment through signed-in CC; blocked by unavailable authenticated verification for external Supabase.

- [x] Training orders broadcast only to selected active trainees; Clean/Auto, Parcel and Store/Food SQL creation/acceptance isolation tests passed with rolled-back fixtures.
- [ ] Verify selected-recipient training offers on real phones and through signed-in CC; blocked by unavailable external-app login/session and physical devices.

- [x] Remove Clean Auto banner controls and public output while preserving unused saved data; public Clean/Wash contracts and validation tests passed (signed-in screen check unavailable).

- [x] Add Seal Sticker batch PDF generation and download dialog.
- [x] Verify 3-label samples visually and decode both colour modes exactly.
- [x] Standardize order-card paid breakdowns across Clean, Car Wash, Courier, and Store.
- [x] Add audited flat-service estimated time editing to Service Catalogue.
- [x] Dashboard final cleanup: simple 4-line cards, 6 team cards + panel, summary table (gross/discount/net/total).
- [x] Clean: separate Book Now switches for Home and Auto (UI + booking checks).
- [x] Clean: separate opening hours for Auto (copy of Clean), wash slots/bookings use Auto hours, Service Status shows both read-only.
- [x] Board cards: instant bookings show "Now"; Done-today cards show amount only (on the way / arrived shown only while in progress).
- [x] Live Ops redesign: Support two-pane chat (ticks, unread, notes, quick replies, assign), SOS chips, Suggestions list-first + More filters, badge, Business trips on Dashboard, Dispatch Alerts → Settings.

- [x] Add independent Command Center visibility to existing service flags and common settings; keep Customer App statuses unchanged.
- [x] Apply operational menus, dashboard/team/Live Ops and service-selector filtering; preserve all money, finance and reports.
- [x] Verify independent saves, audited access, independent visibility rules (Summary rules superseded below) and available preview sign-in gate; rollback-only SQL checks passed.
- [ ] Verify signed-in visibility controls, operational filtering and Summary rows in the browser; blocked by unavailable staff session for user-managed Supabase.

- [x] Change Dashboard Summary only: strict ON-only rows, visible-row totals and matching Total drill-down for all four periods; 72 tests passed, build OK. Finance/reports and stored data unchanged. Signed-in browser verification blocked by unavailable external Supabase staff session.

- [x] Part A: restore city-only status cards, preserve resume and audited undo; Ops Manager Lucky Draw readers restored. Rollback-only city-isolation, undo, real authenticated-role read/denied-write and nested phone-masking checks passed.
- [x] Part B: shared secure customer pins and default-ON Customers control attached to every embedded map; 80 tests and rollback-only booked-address, count, pagination, viewport, zone and phone checks passed; build OK. No new tables or data deletion.
- [ ] Verify Part A controls and Part B Google Maps behaviour signed in as Super Admin, Ops Manager and Area Partner; blocked by unavailable user-managed Supabase preview session. The actual /dashboard preview loads the Log In gate without page errors. Existing security warnings remain; no new warnings.

- [x] Repair Lucky Draw minute-only coupon guard and protect paid reservations from abandoned-checkout cleanup; rollback-only amount, mismatch, paid/unpaid cleanup tests and all 80 unit tests pass. Restored Rajshree’s CH-10882 through existing recovery: ₹152 paid, ₹144.50 coupon applied, one booking, audit recorded; latest status On the way. Signed-in CC visual verification unavailable without an external Supabase staff session.

- [x] Fix ambiguous setting key in city slot saves; rollback-only authenticated Super Admin/Ops Manager saves, city isolation, audit, Solar-only permission and denied-access checks passed. Existing settings preserved. Signed-in slot controls remain unverified because a staff preview session is unavailable.

- [x] Add protected /mcp with all nine PII-free predefined analytics reports and list_available_reports; caller-scoped Supabase OAuth, existing city/zone RLS, security-invoker views/RPC and metadata-only logging. All three staff-role rollback checks, anonymous refusal, simulated consent approve/deny/expiry/failure checks, 93 tests and ten-tool manifest passed; no new security findings.
- [x] Add /oauth/consent with legacy-path redirect; 98 tests and simulated browser direct-load/refresh/login-return, Allow/Deny, nonstaff denial, expiry/completed and failed-decision checks passed. Publication requested; existing MCP permissions unchanged.
- [ ] Complete a real Claude staff OAuth connection at https://badiyos.com/mcp; DCR discovery now advertises registration_endpoint. Requires the user's Claude connection and staff login.

- [x] Expand protected MCP to 18 tools with Super Admin named details, mandatory masked phones, curated security-invoker read views, unchanged non-admin reports and metadata call logging. Both rollback-only SQL suites, 104 tests, manifest extraction, anonymous MCP and consent checks passed. Custom SQL/every-table exposure deliberately excluded; real Claude staff OAuth remains pending above. Existing security findings unchanged.
- [x] Verify December top-expert sample: Soni Harishchandra Magar, 53 completed jobs / 77 hours, 87 entries, opening ₹2,060, closing/live wallet ₹2,480, +₹420 movement. Effective-date adjustments, distinct bonus types and paginated running balances checked.

- [x] Add opt-in MEG setup, locked attendance and draft/approve statements with audited staff RPCs.
- [x] Add capped travel debits; migrate 193 audited manual debits (₹12,354.68) without changing balances, money or dates; preserve existing earnings/payouts.
- [x] Add daily 00:00–00:05 IST workflow that generates drafts only on month day 1, 19-tool analytics catalog and expert-owned read contract. Starts after publishing.
- [x] Verify money, attendance, migration, approval idempotency, analytics access and unchanged payout definitions via rollback-only SQL; 115 tests, simulated desktop/mobile UI and build passed; review clean.
- [ ] Verify real staff MEG/approval/travel screens and Claude tool call; unavailable user-managed Supabase browser session and user Claude login required.
- [ ] Show MEG/travel labels and statements in separate Expert App; requires changes in that project. Contract: docs/meg-travel-debit.md.
