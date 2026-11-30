-- Run via the migration tool. Read-only, using real records and restricted DB roles.
DO $test$
DECLARE sid uuid; eid uuid; euid uuid; cuid uuid; bid uuid; cid uuid;
        actual bigint; expected bigint; group_key text; result jsonb; denied boolean;
BEGIN
  IF has_function_privilege('authenticated','public.expert_matches_group(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.expert_matches_group(uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Private skill helper must remain inaccessible to both client roles';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
             AND coalesce(qual,'') || coalesce(with_check,'') LIKE '%expert_matches_group%') THEN
    RAISE EXCEPTION 'Client policy still invokes the private helper';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
             WHERE n.nspname='public' AND p.prosrc LIKE '%expert_matches_group%'
             AND (NOT p.prosecdef OR p.proowner <> 'postgres'::regrole)) THEN
    RAISE EXCEPTION 'Private helper has a caller outside its trusted definer boundary';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid='public.staff_live_expert_counts(text,uuid)'::regprocedure
                 AND prosecdef AND proconfig @> ARRAY['search_path=public']
                 AND prosrc LIKE '%is_active_staff%') THEN
    RAISE EXCEPTION 'Staff availability wrapper lost its staff check or fixed search path';
  END IF;
  -- Exact predicate parity, including inactive categories: the resolver is definer-owned.
  SELECT count(*) INTO actual FROM public.experts e
  WHERE public.expert_matches_group(e.id,'solar') IS DISTINCT FROM
    EXISTS (SELECT 1 FROM public.partner_skills ps WHERE ps.expert_id=e.id
            AND ps.status='approved' AND public.booking_capacity_group(ps.service_category_id,NULL)='solar');
  IF actual<>0 THEN RAISE EXCEPTION 'Replacement changed approved Solar skill eligibility'; END IF;
  SELECT auth_user_id INTO sid FROM public.staff_users
    WHERE status='active' AND role='super_admin' AND auth_user_id IS NOT NULL LIMIT 1;
  SELECT id,auth_user_id,city_id INTO eid,euid,cid FROM public.experts
    WHERE auth_user_id IS NOT NULL LIMIT 1;
  SELECT user_id,id INTO cuid,bid FROM public.bookings WHERE user_id IS NOT NULL LIMIT 1;
  IF sid IS NULL OR euid IS NULL OR cuid IS NULL THEN RAISE EXCEPTION 'Real staff/expert/customer test records unavailable'; END IF;
  cid:=coalesce(cid,public.default_city_id());
  PERFORM set_config('request.jwt.claim.sub',sid::text,true);
  PERFORM set_config('role','authenticated',true);
  -- Dashboard open/completed board and Live Ops use these same RLS-protected reads.
  SELECT count(*) INTO actual FROM public.bookings WHERE deleted_at IS NULL
    AND status IN ('confirmed','accepted','expert_assigned','on_the_way','arrived','in_progress');
  SELECT count(*) INTO actual FROM public.bookings WHERE deleted_at IS NULL AND status='completed';
  result:=public.staff_dashboard_overview(current_date,current_date);
  IF result IS NULL THEN RAISE EXCEPTION 'Dashboard report failed'; END IF;
  FOREACH group_key IN ARRAY ARRAY['clean','wash','solar'] LOOP
    result:=public.staff_live_expert_counts(group_key,cid);
    IF NOT (result ? 'online' AND result ? 'free') THEN RAISE EXCEPTION 'Staff availability failed for %',group_key; END IF;
  END LOOP;
  PERFORM public.get_eligible_experts_for_booking(bid);
  -- Direct helper execution is denied even to staff clients.
  denied:=false;
  BEGIN PERFORM public.expert_matches_group(eid,'solar');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Staff client can query private helper'; END IF;
  PERFORM set_config('role','none',true);
  -- Expert App broadcast/read path now plans without a forbidden helper call.
  PERFORM set_config('request.jwt.claim.sub',euid::text,true);
  PERFORM set_config('role','authenticated',true);
  SELECT count(*) INTO actual FROM public.bookings WHERE assigned_expert_id IS NULL AND status='accepted';
  SELECT count(*) INTO actual FROM public.bookings WHERE assigned_expert_id=eid;
  PERFORM set_config('role','none',true);
  -- Customer App booking read and public quote contracts, without creating bookings.
  SELECT count(*) INTO expected FROM public.bookings WHERE user_id=cuid;
  PERFORM set_config('request.jwt.claim.sub',cuid::text,true);
  PERFORM set_config('role','authenticated',true);
  SELECT count(*) INTO actual FROM public.bookings WHERE user_id=cuid;
  IF actual<>expected THEN RAISE EXCEPTION 'Customer own-booking visibility changed'; END IF;
  result:=public.app_solar_quote(cid,6);
  IF (result->>'price')::numeric<>308 THEN RAISE EXCEPTION 'Customer Solar quote changed'; END IF;
  PERFORM set_config('role','none',true);
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('role','anon',true);
  denied:=false;
  BEGIN PERFORM public.expert_matches_group(eid,'solar');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Anonymous helper execution allowed'; END IF;
  denied:=false;
  BEGIN PERFORM public.staff_live_expert_counts('solar',cid);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Anonymous staff counts allowed'; END IF;
  PERFORM set_config('role','none',true);
  RAISE NOTICE 'Passed: restricted-role board/Live Ops reads, all-group staff availability, eligible-expert RPC, expert/customer reads, Solar quote and private-helper denial';
END $test$;