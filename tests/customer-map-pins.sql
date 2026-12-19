DO $$ DECLARE sa uuid; ops uuid; z uuid; city_ uuid; p jsonb; a jsonb; old_staff jsonb; expected_ bigint; got_ bigint; BEGIN
 SELECT auth_user_id INTO sa FROM public.staff_users WHERE status='active' AND role='super_admin' LIMIT 1;
 SELECT auth_user_id INTO ops FROM public.staff_users WHERE status='active' AND role='ops_manager' LIMIT 1;
 SELECT to_jsonb(s) INTO old_staff FROM public.staff_users s WHERE auth_user_id=ops;
 SELECT zz.id,zz.city_id INTO z,city_ FROM public.zones zz JOIN public.bookings b ON extensions.ST_Covers(zz.geom::extensions.geometry,extensions.ST_SetSRID(extensions.ST_MakePoint(b.booking_lng::double precision,b.booking_lat::double precision),4326)) WHERE b.booking_lat IS NOT NULL AND b.booking_lng IS NOT NULL LIMIT 1;
 BEGIN
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 p:=public.staff_customer_map_pins(sa);
 IF jsonb_array_length(p->'pins')=0 THEN RAISE EXCEPTION 'Booked customer locations missing'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'pins') pin GROUP BY pin->>'id' HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate address pins'; END IF;
 FOR a IN SELECT * FROM jsonb_array_elements(p->'pins') LOOP
 SELECT (SELECT count(*) FROM public.bookings WHERE user_id=(split_part(a->>'id',':',1))::uuid)+(SELECT count(*) FROM public.merchant_orders WHERE user_id=(split_part(a->>'id',':',1))::uuid)+(SELECT count(*) FROM public.courier_orders WHERE customer_id=(split_part(a->>'id',':',1))::uuid AND merchant_order_id IS NULL AND store_order_id IS NULL) INTO expected_;
 IF (a->>'booking_count')::bigint<>expected_ THEN RAISE EXCEPTION 'Booking total wrong'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.bookings b LEFT JOIN public.addresses ad ON ad.id=b.address_id AND ad.user_id=b.user_id WHERE b.user_id=(split_part(a->>'id',':',1))::uuid AND (CASE WHEN b.booking_lat IS NOT NULL AND b.booking_lng IS NOT NULL THEN b.booking_lat ELSE ad.latitude END)=(a->>'lat')::numeric AND (CASE WHEN b.booking_lat IS NOT NULL AND b.booking_lng IS NOT NULL THEN b.booking_lng ELSE ad.longitude END)=(a->>'lng')::numeric UNION ALL SELECT 1 FROM public.merchant_orders m LEFT JOIN public.addresses ad ON ad.id=m.address_id AND ad.user_id=m.user_id WHERE m.user_id=(split_part(a->>'id',':',1))::uuid AND (CASE WHEN m.delivery_lat IS NOT NULL AND m.delivery_lng IS NOT NULL THEN m.delivery_lat ELSE ad.latitude END)=(a->>'lat')::numeric AND (CASE WHEN m.delivery_lat IS NOT NULL AND m.delivery_lng IS NOT NULL THEN m.delivery_lng ELSE ad.longitude END)=(a->>'lng')::numeric UNION ALL SELECT 1 FROM public.courier_orders c WHERE c.customer_id=(split_part(a->>'id',':',1))::uuid AND c.pickup_lat=(a->>'lat')::numeric AND c.pickup_lng=(a->>'lng')::numeric AND merchant_order_id IS NULL AND store_order_id IS NULL) THEN RAISE EXCEPTION 'Pin not a booked address'; END IF;
 END LOOP;
 a:=public.staff_customer_map_pins(sa,NULL,-1,-1,1,1); IF jsonb_array_length(a->'pins')<>0 THEN RAISE EXCEPTION 'Viewport ignored'; END IF;
 UPDATE public.staff_users SET role='area_partner',zone_id=z WHERE auth_user_id=ops;
 p:=public.staff_customer_map_pins(ops,city_);
 IF jsonb_array_length(p->'pins')=0 THEN RAISE EXCEPTION 'Area Partner assigned-zone pins missing'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'pins') pin WHERE NOT EXISTS(SELECT 1 FROM public.zones zz WHERE (zz.id=z OR zz.id IN(SELECT sz.zone_id FROM public.staff_user_zones sz JOIN public.staff_users s ON s.id=sz.staff_user_id WHERE s.auth_user_id=ops)) AND extensions.ST_Covers(zz.geom::extensions.geometry,extensions.ST_SetSRID(extensions.ST_MakePoint((pin->>'lng')::double precision,(pin->>'lat')::double precision),4326)))) THEN RAISE EXCEPTION 'Area Partner saw outside zone'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'pins') pin JOIN public.users u ON u.id=(split_part(pin->>'id',':',1))::uuid WHERE pin->>'phone' IS DISTINCT FROM public.mask_phone(u.phone)) THEN RAISE EXCEPTION 'Phone not masked'; END IF;
 BEGIN PERFORM public.staff_customer_map_pins('00000000-0000-0000-0000-000000000000'); RAISE EXCEPTION 'Invalid staff accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 BEGIN PERFORM public.staff_customer_map_pins(sa); RAISE EXCEPTION 'Client accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF has_function_privilege('anon','public.staff_customer_map_pins(uuid,uuid,numeric,numeric,numeric,numeric,text)','EXECUTE') OR has_function_privilege('authenticated','public.staff_customer_map_pins(uuid,uuid,numeric,numeric,numeric,numeric,text)','EXECUTE') THEN RAISE EXCEPTION 'Reader exposed directly'; END IF;
 RAISE SQLSTATE 'ZX001' USING MESSAGE='rollback pin tests';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 IF (SELECT to_jsonb(s) FROM public.staff_users s WHERE auth_user_id=ops) IS DISTINCT FROM old_staff THEN RAISE EXCEPTION 'Staff fixture persisted'; END IF;
END $$;