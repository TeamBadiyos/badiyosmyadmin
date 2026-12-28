-- Run against the connected database. All settings and audit writes roll back.
DO $test$
DECLARE
  sa uuid; ops uuid; city uuid; ops_city uuid; before_rows jsonb;
  patch jsonb := '{"default_slot_capacity":"7","slot_capacity_enabled":"1","slot_capacity_mode":"manual","clean_band_morning_end":"660","clean_band_day_end":"960","wash_default_slot_capacity":"3"}';
BEGIN
  SELECT auth_user_id INTO STRICT sa FROM public.staff_users WHERE status='active' AND role='super_admin' LIMIT 1;
  SELECT auth_user_id INTO STRICT ops FROM public.staff_users WHERE status='active' AND role='ops_manager' LIMIT 1;
  SELECT jsonb_agg(to_jsonb(s) ORDER BY city_id,key) INTO before_rows FROM public.city_ops_settings s;
  BEGIN
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',sa)::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT unnest(public.staff_allowed_city_ids()) INTO STRICT city LIMIT 1;
    PERFORM public.staff_set_city_ops(city,patch);
    IF (SELECT count(*) FROM public.city_ops_settings s JOIN jsonb_each_text(patch) p ON s.key=p.key AND s.value=p.value WHERE s.city_id=city) <> (SELECT count(*) FROM jsonb_each_text(patch)) THEN
      RAISE EXCEPTION 'Slot settings did not save';
    END IF;
    EXECUTE 'RESET ROLE';
    IF NOT EXISTS(SELECT 1 FROM public.audit_logs WHERE actor_id=sa AND action='city_ops_update' AND target_id=city AND after_state=patch) THEN RAISE EXCEPTION 'Save not audited'; END IF;
    IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY city_id,key) FROM public.city_ops_settings s WHERE city_id<>city) IS DISTINCT FROM (SELECT jsonb_agg(x ORDER BY x->>'city_id',x->>'key') FROM jsonb_array_elements(before_rows) x WHERE (x->>'city_id')::uuid<>city) THEN RAISE EXCEPTION 'Other city changed'; END IF;
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',ops)::text,true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT unnest(public.staff_allowed_city_ids()) INTO STRICT ops_city LIMIT 1;
    PERFORM public.staff_set_city_ops(ops_city,'{"default_slot_capacity":"8"}');
    BEGIN
      PERFORM public.staff_set_city_ops(ops_city,'{"solar_default_slot_capacity":"2"}');
      RAISE EXCEPTION 'Ops Solar write accepted';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Only Super Admin can change Solar settings' THEN RAISE; END IF; END;
    BEGIN
      PERFORM public.staff_set_city_ops(gen_random_uuid(),'{"default_slot_capacity":"8"}');
      RAISE EXCEPTION 'Disallowed city accepted';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Not allowed for this city' THEN RAISE; END IF; END;
    PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',sa)::text,true);
    PERFORM public.staff_set_city_ops(city,'{"solar_default_slot_capacity":"2"}');
    BEGIN
      PERFORM public.staff_set_city_ops(city,'{"unknown_test_setting":"1"}');
      RAISE EXCEPTION 'Unknown key accepted';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Unknown setting unknown_test_setting' THEN RAISE; END IF; END;
    PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000000"}',true);
    BEGIN
      PERFORM public.staff_set_city_ops(city,'{"default_slot_capacity":"8"}');
      RAISE EXCEPTION 'Nonstaff accepted';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Not allowed for this city' THEN RAISE; END IF; END;
    EXECUTE 'RESET ROLE';
    RAISE SQLSTATE 'ZX001' USING MESSAGE='Rollback successful regression checks';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
  IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY city_id,key) FROM public.city_ops_settings s) IS DISTINCT FROM before_rows THEN RAISE EXCEPTION 'Regression settings persisted'; END IF;
END
$test$;