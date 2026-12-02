-- Rollback-only regression: no entries, accounts, rewards or winners persistently change.
BEGIN;
DO $test$
DECLARE
 c uuid := 'f47ccb58-c1b5-44d2-a5d8-d541c6a29499';
 staff_id uuid; entry_id uuid; overview jsonb; baseline jsonb; rejected boolean;
BEGIN
 SELECT auth_user_id INTO staff_id FROM public.staff_users WHERE role='super_admin' AND status='active' AND auth_user_id IS NOT NULL LIMIT 1;
 ASSERT staff_id IS NOT NULL, 'Active staff fixture required';
 SELECT id INTO entry_id FROM public.lucky_draw_offline_entries WHERE campaign_id=c ORDER BY created_at LIMIT 1;
 baseline := jsonb_build_object(
 'users',(SELECT count(*) FROM public.users),
 'enrolments',(SELECT count(*) FROM public.lucky_draw_enrolments WHERE campaign_id=c),
 'tickets',(SELECT count(*) FROM public.lucky_draw_tickets WHERE campaign_id=c),
 'rewards',(SELECT count(*) FROM public.reward_ledger),
 'coupons',(SELECT count(*) FROM public.coupons),
 'winners',(SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.id),'[]') FROM public.lucky_draw_winners w WHERE campaign_id=c),
 'published',(SELECT published_winners FROM public.lucky_draw_campaigns WHERE id=c),
 'leaderboard',(SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.user_id),'[]') FROM public.lucky_draw_lb_standings(c) l));
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff_id,'role','authenticated')::text,true);
 overview := public.staff_lucky_draw_overview(c);
 ASSERT (overview->>'enrolled')::int=2112, 'Expected 265 online + 1847 offline enrolments';
 ASSERT (overview->>'total_entries')::int=2282, 'Expected 435 online tickets + 1847 offline entries';
 ASSERT jsonb_array_length(overview->'offline_entries')=1847, 'Offline list truncated';
 ASSERT jsonb_array_length(overview->'enrolments')=265, 'Online member list changed';
 ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(overview->'offline_entries') r WHERE (r->>'referrals')::int<>0), 'Offline referrals must be zero';
 ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(overview->'offline_entries') r WHERE (r->>'entries')::int<>1), 'Offline entry count must be one';
 ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(overview->'offline_entries') r JOIN public.lucky_draw_offline_entries o ON o.id=(r->>'offline_entry_id')::uuid WHERE (r->>'enrolled_at')::timestamptz IS DISTINCT FROM o.created_at), 'Enrolled date differs from creation';
 ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(overview->'offline_entries') r JOIN public.lucky_draw_offline_entries o ON o.id=(r->>'offline_entry_id')::uuid WHERE coalesce(o.phone,'')='' AND r->>'phone' IS NOT NULL), 'Blank phones must stay blank';
 ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid='public.lucky_draw_offline_entries'::regclass), 'RLS disabled';
 ASSERT NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='lucky_draw_offline_entries'), 'Client table policies introduced';
 ASSERT NOT has_function_privilege('anon','public.staff_lucky_draw_offline_entries(uuid)','EXECUTE'), 'Anonymous helper access';
 ASSERT NOT has_function_privilege('authenticated','public.staff_lucky_draw_offline_entries(uuid)','EXECUTE'), 'Customer helper access';
 ASSERT NOT has_function_privilege('authenticated','public.staff_lucky_draw_edit_offline_entry(uuid,uuid,text,text,uuid)','EXECUTE'), 'Customer edit access';
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 rejected:=false;
 BEGIN PERFORM public.staff_lucky_draw_overview(c); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 ASSERT rejected, 'Non-staff overview accepted';
 rejected:=false;
 BEGIN PERFORM public.staff_lucky_draw_edit_offline_entry(c,entry_id,'Regression Entry','+919123456789',staff_id); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 ASSERT rejected, 'Untrusted edit accepted';
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 rejected:=false;
 BEGIN PERFORM public.staff_lucky_draw_edit_offline_entry(c,entry_id,'Regression Entry','+919123456789',gen_random_uuid()); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 ASSERT rejected, 'Invalid staff identity accepted';
 rejected:=false;
 BEGIN PERFORM public.staff_lucky_draw_edit_offline_entry(gen_random_uuid(),entry_id,'Regression Entry','+919123456789',staff_id); EXCEPTION WHEN raise_exception THEN rejected:=true; END;
 ASSERT rejected, 'Cross-campaign edit accepted';
 PERFORM public.staff_lucky_draw_edit_offline_entry(c,entry_id,'Regression Entry','9123456789',staff_id);
 ASSERT (SELECT full_name='Regression Entry' AND phone='+919123456789' AND status='filled' FROM public.lucky_draw_offline_entries WHERE id=entry_id), 'Edit did not save filled name and normalized phone';
 ASSERT EXISTS (SELECT 1 FROM public.audit_logs WHERE target_table='lucky_draw_campaigns' AND target_id=c AND action='offline_entry_edited' AND actor_id=staff_id AND after_state->>'entry_id'=entry_id::text AND after_state->>'full_name'='Regression Entry'), 'Edit audit missing';
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',staff_id,'role','authenticated')::text,true);
 ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(public.staff_lucky_draw_history(c)) h WHERE h->>'action'='offline_entry_edited' AND h->'after'->>'entry_id'=entry_id::text), 'Edit absent from History';
 ASSERT baseline=jsonb_build_object(
 'users',(SELECT count(*) FROM public.users),
 'enrolments',(SELECT count(*) FROM public.lucky_draw_enrolments WHERE campaign_id=c),
 'tickets',(SELECT count(*) FROM public.lucky_draw_tickets WHERE campaign_id=c),
 'rewards',(SELECT count(*) FROM public.reward_ledger),
 'coupons',(SELECT count(*) FROM public.coupons),
 'winners',(SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.id),'[]') FROM public.lucky_draw_winners w WHERE campaign_id=c),
 'published',(SELECT published_winners FROM public.lucky_draw_campaigns WHERE id=c),
 'leaderboard',(SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.user_id),'[]') FROM public.lucky_draw_lb_standings(c) l)), 'Accounts, benefits, members or winners changed';
 RAISE NOTICE 'Offline enrolment, count, edit, History and isolation checks passed';
END $test$;
-- Exercise the actual staff database role, not just claims under postgres.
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