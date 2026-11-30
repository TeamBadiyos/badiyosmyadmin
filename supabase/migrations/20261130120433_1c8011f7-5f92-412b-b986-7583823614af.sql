-- Run through the approved migration tool. All test writes roll back.
DO $test$
DECLARE
 cid uuid := public.default_city_id(); sid uuid; uid uuid; b public.bookings;
 q jsonb; plan uuid; lat_ numeric; lng_ numeric;
 auto_quote jsonb; home_auto_settings jsonb; solar_flags jsonb;
BEGIN
 SELECT auth_user_id INTO sid FROM public.staff_users WHERE role='super_admin' AND status='active' ORDER BY created_at LIMIT 1;
 SELECT id INTO uid FROM public.users ORDER BY created_at LIMIT 1;
 SELECT ST_Y(ST_PointOnSurface(geom)),ST_X(ST_PointOnSurface(geom)) INTO lat_,lng_ FROM public.zones WHERE city_id=cid AND geom IS NOT NULL AND NOT coalesce(is_off,false) ORDER BY created_at LIMIT 1;
 IF sid IS NULL OR uid IS NULL OR lat_ IS NULL THEN RAISE EXCEPTION 'Test prerequisites unavailable'; END IF;
 PERFORM set_config('request.jwt.claim.sub',sid::text,true);
 SELECT public.app_booking_quote(o.id,cid) INTO auto_quote FROM public.service_price_options o JOIN public.services s ON s.id=o.service_id JOIN public.service_categories c ON c.id=s.category_id WHERE c.slug='car-bike-wash' AND o.is_active ORDER BY o.display_order LIMIT 1;
 SELECT jsonb_agg(to_jsonb(s) ORDER BY city_id,key) INTO home_auto_settings FROM public.city_ops_settings s WHERE key LIKE 'clean_%' OR key LIKE 'wash_%';
 SELECT jsonb_agg(to_jsonb(f) ORDER BY city_id) INTO solar_flags FROM public.service_flags f WHERE service_key='solar';
 IF EXISTS(SELECT 1 FROM public.service_flags WHERE service_key='solar' AND status<>'coming_soon') THEN RAISE EXCEPTION 'Solar not Coming Soon'; END IF;
 IF EXISTS(SELECT 1 FROM public.partner_commission_plans p LEFT JOIN public.partner_plan_lines l ON l.plan_id=p.id AND l.line_key='solar' WHERE l.plan_id IS NULL OR l.enabled OR l.pct<>0) THEN RAISE EXCEPTION 'Solar plans must default OFF at zero'; END IF;
 q:=public.app_solar_quote(cid,3);
 IF (q->>'price')::numeric<>149 OR (q->>'gst_rate')::numeric<>18 OR (q->>'gst_amount')::numeric<>27 OR (q->>'total')::numeric<>176 THEN RAISE EXCEPTION '3 kW net price/GST checkout failed'; END IF;
 IF auto_quote IS NULL OR q->>'gst_rate' IS DISTINCT FROM auto_quote->>'gst_rate' THEN RAISE EXCEPTION 'Solar/Auto GST rate mismatch'; END IF;
 IF (public.app_solar_quote(cid,5)->>'price')::numeric<>249 OR (public.app_solar_quote(cid,6)->>'price')::numeric<>308 OR (public.app_solar_quote(cid,7)->>'price')::numeric<>367 THEN RAISE EXCEPTION 'Solar net tier formula failed'; END IF;
 BEGIN
  PERFORM set_config('app.booking_bypass','on',true);
  INSERT INTO public.bookings(user_id,city_id,service_category_id,price_option_id,slot_type,scheduled_date,scheduled_time_slot,solar_system_kw,booking_lat,booking_lng)
  VALUES(uid,cid,'dcbc05f7-495d-4bf7-8d2a-d5b21297b582','51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','scheduled',current_date+10,'09:00 AM',3,lat_,lng_) RETURNING * INTO b;
  IF b.price<>149 OR b.snapshot_expert_payout<>104.30 OR b.solar_payout_percent<>70 THEN RAISE EXCEPTION 'Expert must receive 70 percent of net price, not GST'; END IF;
  IF b.snapshot_partner_payout<>0 THEN RAISE EXCEPTION 'Solar partner share must be zero'; END IF;
  IF b.total_amount<>(q->>'total')::numeric OR b.gst_amount<>(q->>'gst_amount')::numeric THEN RAISE EXCEPTION 'Booking/checkout GST mismatch'; END IF;
  PERFORM public.staff_solar_settings(cid,'{"prices":[{"id":"51f2c484-cb70-4bfa-8d09-d8574a8e3ae1","mrp":299,"offer":149,"offer_on":false},{"id":"51f2c484-cb70-4bfa-8d09-d8574a8e3ae2","mrp":449,"offer":249,"offer_on":false}]}'::jsonb);
  IF (public.app_solar_quote(cid,3)->>'price')::numeric<>299 OR (public.app_solar_quote(cid,5)->>'price')::numeric<>449 THEN RAISE EXCEPTION 'MRPs must be stored net'; END IF;
  PERFORM public.staff_partner_plan_upsert('{"name":"Solar net test - rollback","partner_type":"growth","lines":[]}'::jsonb);
  SELECT id INTO plan FROM public.partner_commission_plans WHERE name='Solar net test - rollback';
  IF plan IS NULL OR NOT EXISTS(SELECT 1 FROM public.partner_plan_lines WHERE plan_id=plan AND line_key='solar' AND NOT enabled AND pct=0) THEN RAISE EXCEPTION 'Future plan Solar default failed'; END IF;
  IF home_auto_settings IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s) ORDER BY city_id,key) FROM public.city_ops_settings s WHERE key LIKE 'clean_%' OR key LIKE 'wash_%') THEN RAISE EXCEPTION 'Home/Auto settings changed'; END IF;
  IF solar_flags IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(f) ORDER BY city_id) FROM public.service_flags f WHERE service_key='solar') THEN RAISE EXCEPTION 'Solar status changed'; END IF;
  RAISE EXCEPTION 'SOLAR_NET_TEST_ROLLBACK';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'SOLAR_NET_TEST_ROLLBACK' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'Solar GST-exclusive checkout, net expert pay, zero partner share, plan defaults and service isolation passed; all test writes rolled back';
END $test$;