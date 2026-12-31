# Protected badiyos analytics MCP

After republishing, add `https://badiyos.com/mcp` as the remote MCP URL in Claude and complete OAuth using an active Command Center staff account. Existing staff city/zone permissions and saved city selection apply. No shared key or arbitrary SQL endpoint exists.

## Claude automatic registration troubleshooting
On 31 December 2026, the published protected-resource metadata correctly pointed to the direct Supabase Auth issuer, but the issuer discovery document did not advertise `registration_endpoint`. OAuth being enabled does not prove Dynamic Client Registration (DCR) is enabled. Publishing was requested to apply the managed integration configuration; completion and DCR must be checked separately.

Discovery now advertises `registration_endpoint` (31 December 2026). Keep the public Site URL `https://badiyos.com` and Authorization Path `/oauth/consent`. The old `/.lovable/oauth/consent` route redirects to the new route, preserving the authorization ID, so either previously configured path remains compatible. The external project's current Authorization Path cannot be read with the available tools; check it in Supabase Authentication → OAuth Server. Do not invent discovery metadata, add a proxy registration endpoint, substitute session tokens, or weaken staff/RLS checks. No OAuth client or secret has been created as a fallback.

## Reports
`get_overview`, `get_bookings_trend`, `get_customer_metrics`, `get_expert_metrics`, `get_ops_sla`, `get_finance`, `get_marketing`, `get_cancellations`, `get_support`, `list_available_reports`.

Date filters `from` / `to` are inclusive IST dates, default the last 30 days, maximum 366 days. Optional `city` / `zone` are UUIDs. Services: clean, wash, solar, store, food, courier. Trend `group_by`: day, week, hour, weekday, service, area. All services remain in reports regardless of operational visibility. No customer identities, expert names, contacts, precise location, free-text reasons/messages or payment references are returned. Expert UUIDs are used only for expert metrics.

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
