# MEG and Travel Fee (Debit)

## Command Center
Finance → MEG selects a month and expert. Expert profile → Minimum Earning Guarantee sets ON/OFF, monthly amount and effective-from. Super Admin alone changes money settings, posts travel debits and approves statements. Ops Manager can read MEG, mark attendance and generate/recalculate drafts. Area Partners have no MEG controls or financial access.

Present is the default for eligible days. Holiday/Leave deducts one daily rate, Half Day half, and every complete group of three Lates half. Calendar daily rate uses actual days in the month; the start month is prorated from effective-from inclusive. New drafts snapshot the configured amount/start date; later setup edits affect new drafts, not existing statement snapshots. Attendance cannot change after approval. Staff notes are retained in history.

Month earnings use effective-date credits for order/cancellation earnings, outer-zone travel and bonuses. Travel debits, TDS and payout transfers are never subtracted. Positive top-up is the gap between eligible guarantee and earnings. Drafts do not post money. Approval recalculates under an expert lock, locks the statement and posts one earnings-wallet credit dated today. A unique expert/month statement and locked approval prevent duplicate credit, including repeated requests and zero top-ups. Existing payout generators, commission/bonus rules, Wednesday schedule and hold are untouched.

The new monthly draft workflow checks daily at 00:00 Asia/Kolkata (up to 00:05) and creates previous-month drafts only on day 1. Other days do nothing. It uses 30 scheduled runs per 30-day month and starts only after publishing. No separate cron or unauthenticated HTTP endpoint was added. Test workflow can run once from More → Workflows, but the date guard still applies.

## Travel debit
Wallet Adjust → Travel Fee (Debit), ledger Travel Fee (Debit) button, or the expert MEG section opens the same dialog. A linked assigned booking supplies booked minutes/60. The editable hourly rate defaults to ₹20. Each entry snapshots rate, hours, cap and payer choice. Maid pays full debits the actual amount. Company pays extra requires a booking, debits min(actual, cap) and adds only the excess as a Travel operating expense, retaining existing expense classification. No company expense is created for a full maid debit. Travel entries and approved top-up ledger amounts are immutable after posting; normal manual credits retain their existing Edit/Delete controls.

The migration identified manual debits through existing wallet_adjust audit provenance, not guessed reason strings. **193** rows, totaling **₹12,354.68**, gained travel_fee_debit metadata, original_type=manual_debit, and matching travel records with Maid pays full. Ledger amount, reason, created_at, adjustment_date and links are unchanged. All expert balances were compared before/after within the migration; no change was permitted. System migration history is marked with the zero system UUID, never impersonating staff.

## Separate Expert App handoff
This project's Expert App is a separate project, so its UI has not been edited here. Its existing direct wallet statement reader receives wallet_ledger.entry_kind/original_type/linked_booking_id when selected; show entry_kind=travel_fee_debit as **Travel Fee (Debit)** and entry_kind=meg_top_up as **MEG Top-up**, separate from Travel fee credits. Do not alter credit/debit signs, balance or payout accounting.

Authenticated expert-owned read RPCs:
- app_my_meg_statements(_limit=24,_offset=0): statement snapshots and approval status, scoped to the signed-in expert.
- app_my_travel_debits(_from,_to,_limit=200,_offset=0): booked travel split and note, scoped to the signed-in expert.
No expert can write attendance, settings, approvals or travel costs. Finance mutations are service-only RPCs reached through the authenticated Command Center wrapper, which verifies is_active_staff using the caller session before using the existing server client. The SQL action wrapper revalidates the trusted staff identity, sets caller claims only for the transaction, applies saved city access, and restores claims.

## Analytics
Generated MCP catalog: 19 tools, including get_meg_statements. Expert statements include meg_statements and travel_debits; normalized wallet entries distinguish travel_fee_debit from travel_fee and meg_top_up. Curated views use security_invoker/security_barrier and existing staff city/zone scoping. Names require Super Admin; phones always masked; notes/free text and credentials are omitted. Each call writes only start/success/error metadata; logging failures block responses. Republish before Claude can use the revised catalog at https://badiyos.com/mcp. Existing Supabase and OAuth were reused; no new external service was enabled.

## Verification
115 unit tests passed. Rollback-only SQL tests exercised attendance math, proration, full/capped debit balances, separate company expense, disabled-setting draft snapshot approval, approval date, duplicate approval, approved locks, masked analytics, access denial and unchanged payout function definitions. No test settings, statements, costs or balances remain. Browser simulation exercised setup controls, attendance save and ₹70/2-hour/₹20 cap preview (₹40 maid, ₹30 company) on desktop/mobile. Real staff sign-in cannot be minted for user-managed Supabase; real signed-in financial UI, Expert App UI and Claude calls remain unverified. Review returned zero critical/high findings. Pre-existing database security findings remain unchanged; the new service-only mutations introduced no security findings.
