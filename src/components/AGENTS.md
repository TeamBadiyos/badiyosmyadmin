# Lucky Draw enrolments
- Merge offline reference rows only in Enrolments; keep online member arrays for winners and leaderboard — why: reference entries must never receive account benefits.
- Read offline rows through the staff overview and edit through the authenticated Super Admin server function calling a service-only RPC with verified actor identity — why: table RLS stays policy-free and customer RPC access stays revoked.

# Service visibility
- Keep global visibility in existing flags, parent segments and app config; use a read-only invoker customer RPC and service-only audited writer after active Super Admin validation — why: one settings source without customer write access or catalogue deletion.

# Clean Home hero media
- Keep Image/Video and poster in the existing Clean Home hero payload and catalog-images bucket; validate MP4 bytes and size in authenticated staff uploads — why: no second settings source or client-trusted media permissions.
# Command Center visibility
- Operational service menus, filters, boards and service-only team cards use useCCVisibility/cc-visibility aliases over service_flags.show_in_command_center, independent of Customer App status; All cities keeps a service shown in any permitted city — why: one presentation rule without changing data access or public statuses.
- Dashboard Summary filters strictly by CC visibility before rendering and totaling, for every period; its Total drill-down uses the same visible services. Never apply CC visibility to finance, reports or the common Service Visibility settings — why: money and re-enabling controls must remain accessible.
