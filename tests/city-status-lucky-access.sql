DO $$ DECLARE c uuid:=gen_random_uuid(); f uuid; main_f uuid; sa uuid; ops uuid; campaign uuid; before_ jsonb; a uuid; t timestamptz:=now()+interval '2 days'; BEGIN
 SELECT auth_user_id INTO sa FROM public.staff_users WHERE status='active' AND role='super_admin' LIMIT 1;
 SELECT auth_user_id INTO ops FROM public.staff_users WHERE status='active' AND role='ops_manager' LIMIT 1;
 SELECT id INTO campaign FROM public.lucky_draw_campaigns LIMIT 1;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY id) INTO before_ FROM public.service_flags s;
 BEGIN
 INSERT INTO public.cities(id,name,state,state_code,status,is_default) VALUES(c,'Regression check city','Maharashtra','27','active',false);
 INSERT INTO public.service_flags(service_key,city,city_id,label,status,is_active,resume_at) VALUES('clean','Regression check city',c,'Clean Home','live',true,t) RETURNING id INTO f;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
 a:=(public.staff_set_city_service_status(f,'temporarily_stopped','City pause',NULL,t,NULL,sa)->>'undoToken')::uuid;
 IF NOT EXISTS(SELECT 1 FROM public.service_flags WHERE id=f AND status='temporarily_stopped' AND resume_at=t AND status_message_en='City pause') THEN RAISE EXCEPTION 'City pause failed'; END IF;
 IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.service_flags s WHERE city_id<>c) IS DISTINCT FROM before_ THEN RAISE EXCEPTION 'Other city changed'; END IF;
 PERFORM public.staff_undo_city_service_status(a,sa);
 IF NOT EXISTS(SELECT 1 FROM public.service_flags WHERE id=f AND status='live' AND resume_at=t) THEN RAISE EXCEPTION 'Undo failed'; END IF;
 a:=(public.staff_set_city_service_status(f,'hidden',NULL,NULL,NULL,NULL,sa)->>'undoToken')::uuid;
 IF (SELECT resume_at FROM public.service_flags WHERE id=f) IS DISTINCT FROM t THEN RAISE EXCEPTION 'Hidden cleared resume'; END IF;
 BEGIN PERFORM public.staff_set_city_service_status(f,'live',NULL,NULL,NULL,NULL,ops); RAISE EXCEPTION 'Ops write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',ops)::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.staff_lucky_draw_overview(campaign); PERFORM public.staff_lucky_draw_coupon_status(campaign); PERFORM public.staff_lucky_draw_history(campaign);
 BEGIN PERFORM public.staff_lucky_draw_run(campaign); RAISE EXCEPTION 'Ops draw accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; WHEN raise_exception THEN IF SQLERRM NOT ILIKE '%super%admin%' THEN RAISE; END IF; END;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000000"}',true);
 BEGIN PERFORM public.staff_lucky_draw_overview(campaign); RAISE EXCEPTION 'Nonstaff accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE SQLSTATE 'ZX001' USING MESSAGE='rollback tests';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.service_flags s) IS DISTINCT FROM before_ THEN RAISE EXCEPTION 'Test data persisted'; END IF;
END $$;