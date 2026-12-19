# Customer pins on Command Center maps

## Part A restoration
Recent visibility work replaced the Services city cards with global status buttons. The global writer cleared resume times. Lucky Draw's list reader allowed Ops Managers, but its detail, offline, coupon and history readers required Super Admins.

Services now lists the existing per-city cards independently of Command Center visibility. Saves identify the exact flag row, preserve scheduled resume times and audit before/after state. Undo uses the same audit row, expires after 10 minutes and refuses after later edits. Both operations are server-only, with verified Super Admin identity and city access checks. No service status or operational record was changed by this release.

Ops Managers can read campaigns, prizes, enrolled entries, draft winners, coupon status and history. Write actions remain Super Admin-only; Ops Manager entries, winners, coupon keys and history use masked phones. Show Contest in Rewards is unrelated to staff access.

## Complete map inventory
- Clean Home, Clean Auto, Solar booking detail and Parcel/Store/Food delivery detail: shared LiveTrackingMap (also reused wherever live tracking is opened).
- Expert detail: ExpertLocationMap.
- Customer address editing, job location editing, training address selection, gifting address/pickup selection: shared PinMap.
- Bulk delivery receiver saved/verified-location comparison: TwoPointMap.
- Zones city/zone/outer-area editor: ZonesV2Page.
- Legacy Draw New Zone and Edit/Redraw Zone dialogs: both existing Google Maps instances in ZonesPage.
- Store/Food location-change approvals: Current and New location maps, now Google Maps JS previews with the original point and external link preserved.
External “Open in Google Maps” links open a third-party site, not another Command Center map.

## Data and access
No new tables. staff_customer_map_pins reads existing bookings (snapshot coordinates, saved address fallback), merchant_orders (delivery address), and standalone courier_orders (customer pickup address). Linked commerce deliveries are counted once, not again as Parcel orders. All services and statuses are included. A customer with multiple distinct coordinates gets multiple locations. Unbooked saved addresses do not appear.

The server validates the signed-in staff member and calls a service-only reader. It independently checks active staff, allowed cities and, for Area Partners, exact coordinates inside their assigned live-zone polygons. Only Super Admins receive raw phones. Counts cover the caller's permitted city/zone scope; no outside-zone addresses are returned. Queries are viewport-bounded and paginated (1,000 locations per response), with totals and deduplication in SQL.

## Map behaviour
Every map has Customers ON by default. Small indigo pins distinguish customers from existing blue zone-edit and green/red job pins. Nearby locations cluster into numbered circles; clicking zooms in. At full zoom, coincident locations open a scrollable customer list. Individual pins show name, total booking count and role-safe phone. Customer overlays do not replace existing markers, lines, camera/follow behaviour or controls. Only clicking a customer cluster changes zoom. Details use text nodes, not customer-provided HTML.

## Checks
- tests/city-status-lucky-access.sql: rollback-only one-city pause, other-city isolation, saved-resume preservation, audited undo, Ops Manager readers and denied writes/nonstaff access.
- tests/customer-map-pins.sql: rollback-only booked-address provenance, deduplication, counts, viewport filtering, Area Partner zone and phone protection, denied direct client access.
- src/lib/customer-map-pins.test.ts: clustering, zoom separation, grid-edge proximity, coincident locations, invalid coordinates, default ON and untouched details.
- All 80 unit tests and the final build passed. tests/customer-map-final-access.sql checks authenticated-role Lucky Draw masking and map keyset pagination.
- Real signed-in city controls, Ops Manager campaigns and Google Maps behaviour remain unavailable for browser verification: the external Supabase project cannot mint a preview session. No credentials requested and no sign-in bypass added.
