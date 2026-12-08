# Customer App visibility contract

Existing storage is reused: service_flags.status for city service/sub-service status, segments.visibility_status for parent status, and app_config.show_contest_in_rewards for the global Rewards contest switch. No catalogue or contest data is deleted.

Customers call `supabase.rpc('app_visibility_settings')` (read-only, SECURITY INVOKER under existing RLS). Its output has:
- `services`: service_key, city, status, visible. Keys: clean (Maid), wash, solar, store, food, courier (Parcel).
- `segments`: slug, status, visible. Clean's parent control does not overwrite child statuses.
- `show_contest_in_rewards`: boolean.

Render a service only when both its parent (if present) and service `visible` are true. Hide the Parcel entry/button when courier is hidden. Coming Soon and Temporarily Stopped remain visible; preserve the existing disabled-order behavior. Hide only the contest section of Rewards when the contest flag is false; retain coupons and other Rewards content.

Global controls update all current city rows atomically. Other city availability controls remain in place. New cities retain their existing defaults until changed.

The separate Customer App source is not present in this checkout. Its rendering integration and phone verification are not claimed complete. Signed-in Command Center checks are also unavailable because this user-managed Supabase cannot mint a preview session. Rollback-only SQL covers customer reads, blocked writes, staff changes, audits and unchanged booking/catalogue/contest data.