-- All temporary staff activation and log records are rolled back.
DO $$
DECLARE uid uuid; sid uuid; allowed_zone uuid; other_zone uuid; output jsonb; report text; denied boolean; expected bigint;
BEGIN
 BEGIN
  SELECT auth_user_id,id,zone_id INTO uid,sid,allowed_zone FROM public.staff_users WHERE role='area_partner' LIMIT 1;
  IF uid IS NULL OR allowed_zone IS NULL THEN RAISE EXCEPTION 'Area Partner fixture unavailable'; END IF;
  SELECT id INTO other_zone FROM public.zones WHERE id<>allowed_zone AND deleted_at IS NULL LIMIT 1;
  UPDATE public.staff_users SET status='active' WHERE id=sid;
  DELETE FROM public.staff_user_zones WHERE staff_user_id=sid;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  IF EXISTS(SELECT 1 FROM analytics.orders_v WHERE zone_id IS DISTINCT FROM allowed_zone OR service NOT IN ('clean','wash','solar')) THEN RAISE EXCEPTION 'Area Partner order leak'; END IF;
  IF EXISTS(SELECT 1 FROM analytics.support_v WHERE zone_id IS DISTINCT FROM allowed_zone) THEN RAISE EXCEPTION 'Area Partner support leak'; END IF;
  IF EXISTS(SELECT 1 FROM analytics.lucky_draw_v) THEN RAISE EXCEPTION 'Area Partner global campaign leak'; END IF;
  FOREACH report IN ARRAY ARRAY['get_overview','get_bookings_trend','get_customer_metrics','get_expert_metrics','get_ops_sla','get_finance','get_marketing','get_cancellations','get_support'] LOOP
   output:=public.mcp_analytics_report(report,'2026-12-02','2026-12-31');
   IF output->>'report'<>report THEN RAISE EXCEPTION 'Area Partner report failed %',report; END IF;
   PERFORM public.mcp_log_call(report,'success',1);
  END LOOP;
  IF (SELECT count(*) FROM public.mcp_access_log)<>0 THEN RAISE EXCEPTION 'Area Partner can read logs'; END IF;
  denied:=false;
  BEGIN PERFORM public.mcp_analytics_report('get_support','2026-12-02','2026-12-31',NULL,NULL,other_zone); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Forbidden Area Partner zone accepted'; END IF;
  output:=public.mcp_analytics_report('get_marketing','2026-12-02','2026-12-31');
  IF output->'data'->'broadcast_clicks'<>'null'::jsonb OR output->'data'->'lucky_draw'<>'null'::jsonb THEN RAISE EXCEPTION 'Global marketing leak'; END IF;
  output:=public.mcp_analytics_report('get_finance','2026-12-02','2026-12-31',NULL,'clean');
  IF output->'data'->'wallet_movements'<>'null'::jsonb THEN RAISE EXCEPTION 'Wallet service attribution invented'; END IF;
  SELECT count(*) INTO expected FROM analytics.orders_v WHERE created_at>=('2026-12-02'::timestamp AT TIME ZONE 'Asia/Kolkata') AND created_at<('2027-01-01'::timestamp AT TIME ZONE 'Asia/Kolkata');
  output:=public.mcp_analytics_report('get_overview','2026-12-02','2026-12-31');
  IF coalesce((SELECT (p->>'bookings')::bigint FROM jsonb_array_elements(output->'data'->'periods') p WHERE p->>'period'='current'),0)<>expected THEN RAISE EXCEPTION 'Overview mismatches scoped orders'; END IF;
  RESET ROLE;
  RAISE SQLSTATE 'ZX001' USING MESSAGE='Zone tests passed; rollback';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'Area Partner reports, restricted zones, hidden global analytics, private logs and wallet attribution passed; rolled back';
 END;
END $$;
