BEGIN;
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',(SELECT auth_user_id FROM public.staff_users WHERE role='super_admin' AND status='active' AND auth_user_id IS NOT NULL LIMIT 1),'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
DO $staff$
DECLARE o jsonb; exposed bigint := 0;
BEGIN
 o := public.staff_lucky_draw_overview('f47ccb58-c1b5-44d2-a5d8-d541c6a29499');
 ASSERT (o->>'enrolled')::int=2112 AND (o->>'total_entries')::int=2282, 'Signed-in staff totals failed';
 BEGIN SELECT count(*) INTO exposed FROM public.lucky_draw_offline_entries; EXCEPTION WHEN insufficient_privilege THEN exposed:=0; END;
 ASSERT exposed=0, 'Client can directly read offline entries';
END $staff$;
RESET ROLE;
ROLLBACK;