-- All fixtures/settings roll back; verified through the approved migration tool.
DO $test$
DECLARE cid uuid:=public.default_city_id(); uid uuid; sid uuid; bid uuid; b public.bookings; q jsonb; r jsonb; ep numeric; old_auto jsonb; old_home jsonb; no_skill uuid; lat_ numeric; lng_ numeric;
BEGIN
SELECT id INTO uid FROM public.users ORDER BY created_at LIMIT 1;
SELECT auth_user_id INTO sid FROM public.staff_users WHERE role='super_admin' AND status='active' ORDER BY created_at LIMIT 1;
SELECT ST_Y(ST_PointOnSurface(geom)),ST_X(ST_PointOnSurface(geom)) INTO lat_,lng_ FROM public.zones WHERE city_id=cid AND geom IS NOT NULL AND NOT coalesce(is_off,false) ORDER BY created_at LIMIT 1;
IF uid IS NULL OR sid IS NULL THEN RAISE EXCEPTION 'Test prerequisites unavailable'; END IF;
PERFORM set_config('request.jwt.claim.sub',sid::text,true);
SELECT jsonb_agg(to_jsonb(s) ORDER BY key) INTO old_auto FROM city_ops_settings s WHERE city_id=cid AND key LIKE 'wash_%';
SELECT jsonb_agg(to_jsonb(s) ORDER BY key) INTO old_home FROM city_ops_settings s WHERE city_id=cid AND key LIKE 'clean_%';
IF public.booking_capacity_group('dcbc05f7-495d-4bf7-8d2a-d5b21297b582',NULL)<>'solar' OR public.booking_capacity_group('78fb0c2e-94b5-4951-aa61-b5b4e0052d84',NULL)<>'wash' THEN RAISE EXCEPTION 'Category isolation failed'; END IF;
q:=public.app_solar_quote(cid,3); IF (q->>'price')::numeric<>149 THEN RAISE EXCEPTION '3 kW offer failed'; END IF;
q:=public.app_solar_quote(cid,5); IF (q->>'price')::numeric<>249 THEN RAISE EXCEPTION '5 kW offer failed'; END IF;
q:=public.app_solar_quote(cid,6); IF (q->>'price')::numeric<>308 THEN RAISE EXCEPTION '6 kW quote failed'; END IF;
q:=public.app_solar_quote(cid,7); IF (q->>'price')::numeric<>367 THEN RAISE EXCEPTION '7 kW quote failed'; END IF;
IF public.instant_booking_enabled('solar',cid) OR (public.app_book_now_allowed('solar',cid)->>'allowed')::boolean THEN RAISE EXCEPTION 'Solar instant booking enabled'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.slot_window('solar',cid,current_date+10) WHERE first_min=540 AND last_min=1140) THEN RAISE EXCEPTION 'Solar initial 9–19 hours failed'; END IF;
IF public.app_service_content('solar',cid)->'requirements' <> '["Chhat pe paani ka connection","Bijli ka point (electric point)","Stool / seedhi (ladder)"]'::jsonb THEN RAISE EXCEPTION 'Solar requirements failed'; END IF;
BEGIN
PERFORM set_config('app.booking_bypass','on',true);
INSERT INTO public.bookings(user_id,city_id,service_category_id,price_option_id,slot_type,scheduled_date,scheduled_time_slot,solar_system_kw,booking_lat,booking_lng) VALUES(uid,cid,'dcbc05f7-495d-4bf7-8d2a-d5b21297b582','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3','scheduled',current_date+10,'09:00 AM',6,lat_,lng_) RETURNING * INTO b;
bid:=b.id;
IF b.price<>308 OR b.snapshot_expert_payout<>215.60 OR b.snapshot_partner_payout<>0 OR b.solar_payout_percent<>70 OR b.booking_number NOT LIKE 'CS-%' THEN RAISE EXCEPTION 'Solar booking price/payout snapshot failed'; END IF;
IF b.total_amount<>(public.app_solar_quote(cid,6)->>'total')::numeric THEN RAISE EXCEPTION 'Quote/booking mismatch'; END IF;
r:=public.staff_solar_settings(cid,'{"settings":{"solar_payout_percent":"60"}}');
SELECT expert_payout INTO ep FROM public.resolve_booking_payouts(bid); IF ep<>215.60 THEN RAISE EXCEPTION 'Historical payout changed'; END IF;
r:=public.staff_solar_settings(cid,'{"prices":[{"id":"51f2c484-cb70-4bfa-8d09-d8574a8e3ae1","mrp":299,"offer":149,"offer_on":false}]}');
IF (public.app_solar_quote(cid,3)->>'price')::numeric<>299 THEN RAISE EXCEPTION 'Offer toggle failed'; END IF;
BEGIN
INSERT INTO public.bookings(user_id,city_id,service_category_id,price_option_id,slot_type,scheduled_date,scheduled_time_slot,booking_lat,booking_lng) VALUES(uid,cid,'dcbc05f7-495d-4bf7-8d2a-d5b21297b582','51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','now',current_date+10,'09:00 AM',lat_,lng_);
RAISE EXCEPTION 'Instant Solar booking was accepted';
EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Clean Solar supports scheduled bookings only%' THEN RAISE; END IF; END;
BEGIN
INSERT INTO public.bookings(user_id,city_id,service_category_id,price_option_id,slot_type,scheduled_date,scheduled_time_slot,booking_lat,booking_lng) VALUES(uid,cid,'dcbc05f7-495d-4bf7-8d2a-d5b21297b582','51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','scheduled',current_date+10,'09:30 AM',lat_,lng_);
RAISE EXCEPTION 'Half-hour Solar booking was accepted';
EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Clean Solar requires an hourly slot%' THEN RAISE; END IF; END;
SELECT id INTO no_skill FROM experts WHERE NOT public.expert_matches_group(id,'solar') LIMIT 1;
IF no_skill IS NULL THEN RAISE EXCEPTION 'No unskilled fixture expert'; END IF;
BEGIN UPDATE bookings SET assigned_expert_id=no_skill WHERE id=bid; RAISE EXCEPTION 'Unskilled Solar assignment was accepted';
EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Only Solar-skilled experts can be assigned%' THEN RAISE; END IF; END;
IF old_auto IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s) ORDER BY key) FROM city_ops_settings s WHERE city_id=cid AND key LIKE 'wash_%') OR old_home IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s) ORDER BY key) FROM city_ops_settings s WHERE city_id=cid AND key LIKE 'clean_%') THEN RAISE EXCEPTION 'Home/Auto settings changed'; END IF;
RAISE EXCEPTION 'SOLAR_TEST_ROLLBACK';
EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'SOLAR_TEST_ROLLBACK' THEN RAISE; END IF;
END;
RAISE NOTICE 'Solar quotes, payout snapshot, offer switch, hourly-only slots, skill guard and Home/Auto isolation passed; fixtures rolled back';
END $test$;