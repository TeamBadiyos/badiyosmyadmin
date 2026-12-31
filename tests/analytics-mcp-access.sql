-- Rollback-only regression: no log, staff scope or business changes persist.
DO $$
DECLARE uid uuid; role_name text; report text; output jsonb; denied boolean; before_logs bigint;
BEGIN
 SELECT count(*) INTO before_logs FROM public.mcp_access_log;
 BEGIN
  FOR uid,role_name IN SELECT auth_user_id,role FROM public.staff_users WHERE status='active' AND role IN ('super_admin','ops_manager') LOOP
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   SET LOCAL ROLE authenticated;
   FOREACH report IN ARRAY ARRAY['get_overview','get_bookings_trend','get_customer_metrics','get_expert_metrics','get_ops_sla','get_finance','get_marketing','get_cancellations','get_support'] LOOP
    output:=public.mcp_analytics_report(report,'2026-12-02','2026-12-31');
    IF output->>'report'<>report OR output->>'timezone'<>'Asia/Kolkata' THEN RAISE EXCEPTION 'Invalid report %',report; END IF;
    IF output::text ~ '"(phone|email|full_name|first_name|address|lat|lng|razorpay_payment_id|razorpay_order_id|start_otp|end_otp|pin_hash|message|subject|customer_id)"\s*:' THEN RAISE EXCEPTION 'PII field in %',report; END IF;
    PERFORM public.mcp_log_call(report,'success',1);
   END LOOP;
   denied:=false;
   BEGIN PERFORM public.mcp_analytics_report('run_sql','2026-12-02','2026-12-31'); EXCEPTION WHEN OTHERS THEN denied:=true; END;
   IF NOT denied THEN RAISE EXCEPTION 'Unknown report accepted'; END IF;
   denied:=false;
   BEGIN PERFORM public.mcp_analytics_report('get_overview','2026-12-02','2026-12-31','00000000-0000-0000-0000-000000000001'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
   IF NOT denied THEN RAISE EXCEPTION 'Forbidden city accepted'; END IF;
   denied:=false;
   BEGIN PERFORM public.mcp_log_call('get_overview','private customer text',1); EXCEPTION WHEN OTHERS THEN denied:=true; END;
   IF NOT denied THEN RAISE EXCEPTION 'Unsafe log metadata accepted'; END IF;
   RESET ROLE;
  END LOOP;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub','00000000-0000-0000-0000-000000000001','role','authenticated')::text,true);
  SET LOCAL ROLE authenticated;
  denied:=false;
  BEGIN PERFORM public.mcp_analytics_report('get_overview','2026-12-02','2026-12-31'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Nonstaff analytics accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.mcp_log_call('get_overview','success',1); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Nonstaff log accepted'; END IF;
  RESET ROLE;
  SET LOCAL ROLE anon;
  denied:=false;
  BEGIN PERFORM public.mcp_analytics_report('get_overview','2026-12-02','2026-12-31'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Anonymous analytics accepted'; END IF;
  RESET ROLE;
  RAISE SQLSTATE 'ZX001' USING MESSAGE='analytics checks passed; rollback';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'All analytics reports, no-PII fields, denied access and logging checks passed; rolled back';
 END;
 IF (SELECT count(*) FROM public.mcp_access_log)<>before_logs THEN RAISE EXCEPTION 'Test log persisted'; END IF;
END $$;
