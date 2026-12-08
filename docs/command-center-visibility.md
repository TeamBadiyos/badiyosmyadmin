# Independent Command Center visibility

## Rule
Turning Show in Command Center OFF removes operational service controls without deleting records, changing Customer App status, or changing Finance and reports. Common Service Visibility settings always list every service.

## Storage and access
`service_flags.show_in_command_center` is the only new column; no new table. The existing global settings switch writes all city rows for its service, as the Customer App global controls already do, but independently. Clean's parent switch applies to its three children. The screen reader verifies active staff and obtains allowed cities through `staff_allowed_city_ids`; the browser predicate selects the current city, or any permitted city for All cities. The writer is service-role-only and verifies active Super Admin, with per-row before/after auditing. No existing table grants or policies change.

## Code-audited operational paths
- Main sidebar and section tabs: Home, Auto, Solar, Store, Food, Parcel. Old direct service tabs return to Dashboard when disabled. Global Service Visibility remains available.
- Dashboard unified board: chips, booking cards, commerce cards, parcel/business-trip cards, counters and audio source lists use filtered records.
- Dashboard team: washers follow Auto; riders remain when any of Store/Food/Parcel is shown; maids follow Home.
- Dashboard Summary: only ON services appear for Today, Yesterday, 7 days and 30 days, regardless of activity or money. Rows wait for visibility settings to load. Total sums those same visible rows; Total drill-down and delivery-refund notes exclude hidden services. This replaces the previous money-active-row exception and all-service Summary total.
- Legacy Pipeline board and Store/Food Live Board: hidden-service order lists and filters use the same predicate; commerce carries structured service ownership.
- Legacy All Bookings: service-group exclusions precede pagination; parcel-type choice/list is hidden when disabled.
- Experts skill dropdown, Demand service dropdown, Demand Most Requested dropdown: disabled choices removed and stale selections no longer constrain hidden filters.
- Training order service picker: uses category slug identity, not labels; hidden options are removed.
- Banners app-tab and service/store target pickers: disabled operational destinations removed; current saved record values are not rewritten.
- Coupon free-service/category choices and campaign destinations/store choices: disabled selectable choices removed; existing coupon/campaign records remain intact.

## Unchanged paths checked in code
- Finance Hub and Reports continue their existing readers with no CC-visibility predicate.
- `staff_dashboard_money` and `staff_dashboard_team` continue unchanged. Summary keeps existing financial calculations; mixed rider cards follow the services their existing reader serves.
- Customer `app_visibility_settings` remains unchanged; database tests compare its entire output before/after CC saves.
- Existing dispatch, booking, refund, payout and delivery logic never read the new field. Only the independent audited writer updates it; operational readers only filter presentation.
- SOS/support/suggestions have no service-selector control to filter; no emergency or support data is suppressed.
- Global settings, service hours, dispatch configuration and financial settings retain configuration values; no settings data is deleted.

## Verification
Pure rule tests cover initial choices, aliases, city behavior, mixed cards, operational nav mapping, strict Summary visibility and visible-only totals for all four periods, all-OFF/loading selection and category identity. `tests/cc-service-visibility.sql` verifies real independent writes, invalid staff/client denial, auditing, parent controls, unchanged Customer App output and complete rollback of fixtures. Signed-in browser checks are unavailable for this user-managed Supabase; preview sign-in gate is checked separately.
