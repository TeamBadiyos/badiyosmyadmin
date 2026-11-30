# Expert matching permission repair

## Deployed helper

`public.expert_matches_group(uuid,text)` is a `STABLE SECURITY DEFINER` SQL function owned by `postgres`, with `search_path=public`. It reads protected `partner_skills` records joined to `service_categories`; it is not a pure, data-independent helper. Its execution remains revoked from `authenticated` and `anon`.

## Call map

| Entry point / screen | Call chain | Security boundary |
| --- | --- | --- |
| Dashboard open and completed boards | `PipelineKanban` → booking reads in `src/lib/live-orders.functions.ts:478,492` → bookings RLS | Authenticated, caller-scoped reads |
| Dashboard counts / Live Ops pending bookings | `src/lib/dashboard.functions.ts` / `listPendingBookings` → bookings RLS | Authenticated, caller-scoped reads |
| Dashboard Clean Home / Auto / Solar availability | `SlotAvailabilityTab` → `getLiveExpertCounts` → `staff_live_expert_counts` → `live_expert_counts` → helper | Both SQL wrappers are postgres-owned definers; outer staff wrapper checks `is_active_staff` and allowed city, with `search_path=public` |
| Staff dispatch / assignment | `get_eligible_experts_for_booking`, `staff_assign_expert`, `staff_reassign_expert`, `staff_handover_booking_expert` → `booking_expert_mode_ok` and/or Solar assignment trigger | Existing postgres-owned, fixed-search-path definer boundaries retained |
| Expert broadcast address and acceptance | `get_broadcast_booking_address`, `claim_booking_as_expert` → `booking_expert_mode_ok` → helper | Existing expert identity checks and postgres-owned definers retained |
| Expert App broadcast / own-booking reads | Direct bookings reads → bookings RLS | Own-expert identity, online/status/mode/radius/zone and approved Solar skill checks |
| Customer booking reads | Direct bookings reads → bookings RLS | Existing own-customer policy retained |
| Booking creation and assignment writes | `app_create_booking_wallet` and other booking writes → `solar_assignment_guard` → helper, when a Solar expert is assigned | Postgres-owned definer trigger; service/payout/booking logic unchanged |

Direct deployed SQL callers are `live_expert_counts`, `booking_expert_mode_ok`, and `solar_assignment_guard`; all are `SECURITY DEFINER`, owned by `postgres`, with `search_path=public`. No Command Center frontend directly calls the helper as an RPC.

## Root cause and narrow repair

The policy **Solar-skilled experts read eligible Solar broadcasts** directly invoked the private helper. PostgreSQL checks access to policy functions when planning booking reads, even when another policy would allow the staff/customer row. Consequently this policy broke unrelated board reads as well as expert reads.

Only that policy's skill predicate changed. It now checks the same expert's approved `partner_skills` rows, using the already-accessible `booking_capacity_group(category_id,NULL)` resolver to identify Solar categories. The expert's own skills are already readable through existing RLS; the resolver handles inactive category visibility without exposing skill records.

Every other predicate in the policy is byte-for-byte retained. All public function ACLs, owners and definer flags were captured and compared across the repair; none changed. Helper calls remain behind the existing backend definer boundaries. No service setting or payout changed.

## Verification

- Reproduced the exact `permission denied for function expert_matches_group` error by reading real bookings as `authenticated` with an active staff identity before the repair; repeated the read successfully afterward with nonzero real rows.
- Ran `tests/expert-matches-group-permissions.sql` through the migration tool using actual restricted database roles, not merely owner-role queries with a JWT subject.
- Passed Dashboard open/completed and Live Ops booking reads, `staff_dashboard_overview`, Clean/Home/Auto/Solar availability, and `get_eligible_experts_for_booking` on a real booking.
- Passed Expert App broadcast/assigned-booking reads and Customer App own-booking visibility plus Solar quote; helper calls remain denied for authenticated and anonymous clients, and anonymous staff counts remain denied.
- Confirmed exact Solar skill-predicate equivalence across existing experts, including category visibility, and checked all remaining direct callers are trusted definers.
- Six existing Solar unit tests passed; preview reports `build OK`.

These are database contract and permission checks, not signed-in screen tests. External Supabase provides no mintable browser session here; separate Expert/Customer App screens, booking creation and successful expert claim/assignment were not driven end-to-end. No live booking or payout was created or changed by the read-only regression checks.