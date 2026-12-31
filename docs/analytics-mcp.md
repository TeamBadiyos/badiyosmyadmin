# Protected badiyos analytics MCP

After republishing, add `https://badiyos.com/mcp` as the remote MCP URL in Claude and complete OAuth using an active Command Center staff account. Existing staff city/zone permissions and saved city selection apply. No shared key or arbitrary SQL endpoint exists.

## Claude automatic registration troubleshooting
On 31 December 2026, the published protected-resource metadata correctly pointed to the direct Supabase Auth issuer, but the issuer discovery document did not advertise `registration_endpoint`. OAuth being enabled does not prove Dynamic Client Registration (DCR) is enabled. Publishing was requested to apply the managed integration configuration; completion and DCR must be checked separately.

Discovery now advertises `registration_endpoint` (31 December 2026). Keep the public Site URL `https://badiyos.com` and Authorization Path `/oauth/consent`. The old `/.lovable/oauth/consent` route redirects to the new route, preserving the authorization ID, so either previously configured path remains compatible. The external project's current Authorization Path cannot be read with the available tools; check it in Supabase Authentication → OAuth Server. Do not invent discovery metadata, add a proxy registration endpoint, substitute session tokens, or weaken staff/RLS checks. No OAuth client or secret has been created as a fallback.

## Reports
`get_overview`, `get_bookings_trend`, `get_customer_metrics`, `get_expert_metrics`, `get_ops_sla`, `get_finance`, `get_marketing`, `get_cancellations`, `get_support`, `list_available_reports`.

Date filters `from` / `to` are inclusive IST dates, default the last 30 days, maximum 366 days. Optional `city` / `zone` are UUIDs. Services: clean, wash, solar, store, food, courier. Trend `group_by`: day, week, hour, weekday, service, area. All services remain in reports regardless of operational visibility. The original nine aggregate reports remain unchanged for non-Super-Admin staff. Super Admin expert metrics add expert names; customer aggregates have no per-customer rows to enrich. The new detail reports allow names and masked phones only. Precise location, addresses, free-text reasons/messages, secrets and payment account details never appear.

## Definitions and unavailable data
- Orders exclude training/deleted Clean jobs and Store-linked courier duplicates. Sales include paid orders. Overview compares equal-length creation-date periods; new/repeat refers to prior accessible orders in the same requested scope.
- Net sales before GST is not HQ profit or GMV. Refunds use the order creation cohort, not refund processing date.
- Expert earnings are stored payout snapshots, not payout transfers. Courier snapshots, historical online hours, no-shows and true margin are unavailable; null is not zero.
- Customer signup cohorts include only customers with accessible orders; unbooked users have no reliable city/zone attribution. Area Partner profile RLS may make signup cohorts unavailable.
- Broadcast attribution can be scoped only through a linked accessible order. Global sends/clicks/Lucky Draw stats require unrestricted staff and no scope filters.
- Every handler first records `started`, then `success` or `error` metadata in `mcp_access_log`. Cancellation retains the start record. Failure to log blocks a report response. Logs contain no request arguments or result data, and are readable only by Super Admins. No business writes are exposed.

## Security
The SDK verifies direct Supabase OAuth issuer, authenticated audience and OAuth `client_id` claim. A copied password-login JWT is not an MCP credential. Reports run as the verified caller with security-invoker views/RPC and existing RLS, with explicit staff/city/zone checks. No service-role client is used. The generated SDK routes supply transport and protected-resource metadata. OAuth discovery was already enabled before this integration; publication is still required for the new endpoint/consent revision.

Verification: 98 tests pass; rollback-only report/access tests cover Super Admin, Ops Manager and Area Partner. The preview rejects unauthenticated MCP calls and serves correct OAuth metadata. Simulated browser checks cover /oauth/consent direct load/refresh, password-login return, staff name/scopes, Allow/Deny, nonstaff denial, completed/expired requests and failed decisions. Publication was requested for the consent-route revision; a real Claude staff OAuth connection remains unverified. No test logs or temporary staff changes persisted.


## Super Admin detail expansion
The generated catalog contains 18 tools. Existing reports and `list_available_reports` remain; eight additions are `list_experts`, `get_expert_statement`, `get_bookings_detail`, `list_customers`, `get_customer_detail`, `get_partner_detail`, `get_lucky_draw_detail` and `list_mcp_read_tables`.

All eight check active Super Admin in the database. Non-admin staff cannot read any `mcp_read` detail view, and their nine reports remain byte-for-byte unchanged. OAuth verification and RLS continue to use the caller's public-key client, never a service-role client. The selected Command Center city still applies. Names are approved only for Super Admin. Every phone uses the ten-digit mobile's first two digits + XXXXXX + last two, including Super Admin. This exception is specific to MCP; normal app phone formatting is untouched.

`get_expert_statement` accepts `expert_id` or `name_search`; ambiguous names are refused. Booking detail accepts `expert_id` or `expert` (name search). Customer and partner detail accept `customer_id` / `partner_id` or `name_search`; Lucky Draw accepts `campaign_id`. `offset` and `limit` (default 200, maximum 1000) page each collection. Check `has_more` and collection totals; add `limit` to `offset` to continue. Lucky Draw requires unrestricted all-city scope and no city/zone/service filter. Expert directories retain all accessible experts and separately report date-filtered period jobs/hours/ratings alongside lifetime totals. Customer directories include customers with an accessible order during the selected creation-date period, with separately labelled scoped lifetime counters and current wallet/coupons. Unbooked users are not assigned a guessed city.

Statements use `wallet_ledger.effective_at`, not entry creation time, so backdated adjustments appear in their correct accounting month. Every entry retains `created_at` as audit time. Running balances include the opening ledger balance and remain continuous across pages. The live expert wallet is separate; ledger-derived balance is not a settled-payout claim. Reason strings never leave the database; recorded weekly/monthly hour bonuses receive distinct safe categories, manual dated adjustments are identified separately, and unknown credits/debits are not dropped. Jobs/hours use completed orders during the period, with Clean's existing updated_at completion proxy noted. Leave days use recorded leave rows; off days and minimum-guarantee fields are null because no guarantee columns were found.

`mcp_detail_access_log` records staff UUID, time, tool, outcome and count. It stores no arguments or returned data. A start log is committed before reading; a success/error follows, and logging failure prevents a detail response. Existing log tables/policies and business data are unchanged.

### Deliberate security boundary
`run_readonly_query` and an every-public-table auto-generator are **not implemented**. A SELECT/WITH check and a read-only transaction do not themselves prevent calls to privileged functions or exposure through nested JSON/free text. `mcp_read` therefore contains explicitly reviewed, security-invoker views only; unreviewed tables, auth/vault, credentials and secret registries are never exposed. New tables require explicit privacy and scope review, not automatic exposure. `list_mcp_read_tables` lists the approved columns without enabling arbitrary SQL.

### December sample
Top expert by completed Clean jobs in December 2026 (completion timestamp proxy): **Soni Harishchandra Magar**, 53 jobs, 77 hours, phone **90XXXXXX38**.

```json
{"expert_id":"d5465406-5dee-488a-9bc0-dac644d3b89c","from":"2026-12-01","to":"2026-12-31","limit":200,"offset":0}
```

Verified live source totals: 87 entries; opening ledger balance ₹2,060; closing ledger balance ₹2,480; current wallet ₹2,480. Basic earnings: 53 credits / ₹6,240. Manual adjustments: 2 credits / ₹160 and 24 debits / ₹1,300. Payout/withdrawal: 4 debits / ₹4,587. TDS: 4 debits / ₹93. Net December movement: +₹420. Recorded leave days: 0; untracked off-day/guarantee fields: null. A 1 December adjustment entered on 31 December remains in 1 December's ledger. Source totals were queried read-only; the sample is not evidence of a live Claude tool call. The real OAuth tool call and final hosted revision remain unverified until republishing and connecting Claude.

Expansion verification: 104 unit tests pass; two rollback-only SQL suites cover Super Admin, Ops Manager and temporarily tested Area Partner permissions, exact non-admin report equality, phone masking, December source totals, effective dates, pagination and logging. Anonymous `/mcp` still returns 401; the browser preserves the consent authorization through Log In. Manifest extraction advertises 18 tools. No real staff preview session can be minted for this user-managed Supabase backend, so signed-in Claude execution and hosted revision are not claimed. Existing Supabase/Auth services were reused; no new external service was enabled.

## MEG and travel debit expansion
The catalog now contains 19 tools, with `get_meg_statements` for Super Admin-only scoped month statements, attendance deductions, earnings, top-ups and travel totals. `get_expert_statement` includes MEG statements and travel debit records with no notes; ledger categories distinguish `travel_fee_debit`, `travel_fee` credit, and `meg_top_up`. Names remain Super Admin-only and phones always masked; all calls are metadata-logged. See docs/meg-travel-debit.md. Republish before connecting the revised catalog.
