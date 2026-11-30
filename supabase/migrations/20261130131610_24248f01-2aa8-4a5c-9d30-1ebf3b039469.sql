DO $repair$
DECLARE old_qual text; new_qual text; sid uuid; acl_before jsonb; rows_seen bigint; reproduced boolean:=false;
BEGIN
 SELECT auth_user_id INTO sid FROM public.staff_users WHERE status='active' AND role='super_admin' AND auth_user_id IS NOT NULL LIMIT 1;
 IF sid IS NULL THEN RAISE EXCEPTION 'No active staff test identity'; END IF;
 SELECT jsonb_agg(jsonb_build_object('oid',p.oid,'acl',p.proacl,'owner',p.proowner,'definer',p.prosecdef) ORDER BY p.oid) INTO acl_before FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public';
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',sid::text,true);
  PERFORM set_config('role','authenticated',true);
  PERFORM b.id FROM public.bookings b LIMIT 1;
 EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM NOT LIKE '%permission denied for function expert_matches_group%' THEN RAISE; END IF;
  reproduced:=true;
 END;
 PERFORM set_config('role','none',true);
 IF NOT reproduced THEN RAISE EXCEPTION 'Original private-helper permission failure was not reproduced'; END IF;
 SELECT qual INTO old_qual FROM pg_policies WHERE schemaname='public' AND tablename='bookings' AND policyname='Solar-skilled experts read eligible Solar broadcasts';
 IF old_qual IS NULL OR strpos(old_qual,'expert_matches_group(e.id, ''solar''::text)')=0 THEN RAISE EXCEPTION 'Expected Solar policy predicate not found'; END IF;
 new_qual:=replace(old_qual,'expert_matches_group(e.id, ''solar''::text)', '(EXISTS (SELECT 1 FROM public.partner_skills solar_ps WHERE solar_ps.expert_id=e.id AND solar_ps.status=''approved'' AND public.booking_capacity_group(solar_ps.service_category_id,NULL)=''solar''))');
 EXECUTE format('ALTER POLICY %I ON public.bookings USING (%s)','Solar-skilled experts read eligible Solar broadcasts',new_qual);
 IF acl_before IS DISTINCT FROM (SELECT jsonb_agg(jsonb_build_object('oid',p.oid,'acl',p.proacl,'owner',p.proowner,'definer',p.prosecdef) ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') THEN RAISE EXCEPTION 'A function permission or definer boundary changed'; END IF;
 PERFORM set_config('request.jwt.claim.sub',sid::text,true);
 PERFORM set_config('role','authenticated',true);
 SELECT count(*) INTO rows_seen FROM public.bookings WHERE deleted_at IS NULL;
 IF rows_seen=0 THEN RAISE EXCEPTION 'Staff regression did not read real bookings'; END IF;
 PERFORM set_config('role','none',true);
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES ('00000000-0000-0000-0000-000000000000','repair_solar_private_helper_policy','bookings',NULL,jsonb_build_object('policy',old_qual),jsonb_build_object('policy',new_qual,'requested_by','Gaurav Baheti','all_function_permissions_unchanged',true,'staff_rows_read',rows_seen));
 RAISE NOTICE 'Original expert_matches_group denial reproduced; staff booking read passed; all function permissions unchanged';
END $repair$;