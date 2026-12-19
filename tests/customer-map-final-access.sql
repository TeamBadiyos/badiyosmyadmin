DO $$ DECLARE ops uuid; sa uuid; c uuid; r jsonb; a jsonb; raw_ text; cursor_ text; BEGIN
 SELECT auth_user_id INTO ops FROM public.staff_users WHERE status='active' AND role='ops_manager' LIMIT 1;
 SELECT auth_user_id INTO sa FROM public.staff_users WHERE status='active' AND role='super_admin' LIMIT 1;
 SELECT id INTO c FROM public.lucky_draw_campaigns LIMIT 1;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',ops)::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 r:=public.staff_lucky_draw_overview(c);
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'enrolments') e WHERE length(regexp_replace(coalesce(e->>'phone',''),'[^0-9]','','g'))>=10) THEN RAISE EXCEPTION 'Ops phone exposed'; END IF;
 PERFORM public.staff_lucky_draw_coupon_status(c); PERFORM public.staff_lucky_draw_history(c);
 EXECUTE 'RESET ROLE';
 IF public.staff_rewards_safe_json('{"before":{"phone":"+917030107026"},"items":[{"person_key":"7030107026"}]}',true)::text LIKE '%7030107026%' THEN RAISE EXCEPTION 'Nested masking failed'; END IF;
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 r:=public.staff_customer_map_pins(sa); IF jsonb_array_length(r->'pins')=0 THEN RAISE EXCEPTION 'Map locations missing'; END IF;
 cursor_:=r->'pins'->0->>'id'; a:=public.staff_customer_map_pins(sa,NULL,-90,-180,90,180,cursor_);
 IF jsonb_array_length(a->'pins')<>jsonb_array_length(r->'pins')-1 THEN RAISE EXCEPTION 'Keyset pagination incorrect'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(a->'pins') p WHERE p->>'id'<=cursor_) THEN RAISE EXCEPTION 'Cursor not applied'; END IF;
 a:=public.staff_customer_map_pins(ops);
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(a->'pins') p WHERE length(regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g'))>=10) THEN RAISE EXCEPTION 'Ops map phone exposed'; END IF;
END $$;