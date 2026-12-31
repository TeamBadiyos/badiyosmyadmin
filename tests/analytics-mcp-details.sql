-- All fixtures/logs are rolled back; no business writes, RLS changes or account edits.
DO $$
DECLARE uid uuid; role_name text; report text; output jsonb; chosen uuid; customer uuid; partner uuid; first_page jsonb; second_page jsonb; denied boolean; before_logs bigint; row_value jsonb;
BEGIN
 SELECT count(*) INTO before_logs FROM public.mcp_detail_access_log;
 BEGIN
  FOR uid,role_name IN SELECT auth_user_id,role FROM public.staff_users WHERE status='active' AND role IN ('super_admin','ops_manager','area_partner') LOOP
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   SET LOCAL ROLE authenticated;
   IF role_name='super_admin' THEN
    IF public.mcp_mask_phone('+919812345621')<>'98XXXXXX21' OR public.mcp_mask_phone('98 1234 5621 ')<>'98XXXXXX21' OR public.mcp_mask_phone('123') IS NOT NULL THEN RAISE EXCEPTION 'Incorrect mandatory mask'; END IF;
    SELECT e.expert_id INTO chosen FROM mcp_read.experts e ORDER BY e.total_jobs DESC,e.expert_id LIMIT 1;
    SELECT c.customer_id INTO customer FROM mcp_read.customers c LIMIT 1;
    SELECT p.partner_id INTO partner FROM mcp_read.partners p LIMIT 1;
    FOREACH report IN ARRAY ARRAY['list_experts','get_bookings_detail','list_customers','list_mcp_read_tables'] LOOP
     output:=public.mcp_detail_report(report,'2026-12-01','2026-12-31');
     IF output->>'report'<>report THEN RAISE EXCEPTION 'Bad report %',report; END IF;
     IF output::text ~ '"(phone|address|landmark|lat|lng|pin_hash|otp|token|secret|bank_account_number|upi_id|reason)"\s*:' THEN RAISE EXCEPTION 'Forbidden field in %',report; END IF;
     PERFORM public.mcp_log_detail(report,'success',1);
    END LOOP;
    IF chosen IS NOT NULL THEN
     output:=public.mcp_detail_report('get_expert_statement','2026-12-01','2026-12-31',_id=>chosen,_limit=>1000);
     IF (output->>'total_rows')::int<>(SELECT count(*) FROM mcp_read.expert_ledger WHERE expert_id=chosen AND effective_at>='2026-12-01 00:00+05:30' AND effective_at<'2027-01-01 00:00+05:30') THEN RAISE EXCEPTION 'Statement omitted entries'; END IF;
     IF (output#>>'{data,closing_balance}')::numeric<>(SELECT coalesce(sum(signed_amount),0) FROM mcp_read.expert_ledger WHERE expert_id=chosen AND effective_at<'2027-01-01 00:00+05:30') THEN RAISE EXCEPTION 'Incorrect closing ledger balance'; END IF;
     first_page:=public.mcp_detail_report('get_expert_statement','2026-12-01','2026-12-31',_id=>chosen,_limit=>1);
     second_page:=public.mcp_detail_report('get_expert_statement','2026-12-01','2026-12-31',_id=>chosen,_offset=>1,_limit=>1);
     IF jsonb_array_length(second_page#>'{data,entries}')>0 AND (second_page#>>'{data,entries,0,running_balance}')::numeric<>(first_page#>>'{data,entries,0,running_balance}')::numeric+(second_page#>>'{data,entries,0,signed_amount}')::numeric THEN RAISE EXCEPTION 'Pagination reset running balance'; END IF;
    END IF;
    IF customer IS NOT NULL THEN PERFORM public.mcp_detail_report('get_customer_detail','2026-12-01','2026-12-31',_id=>customer); END IF;
    IF partner IS NOT NULL THEN PERFORM public.mcp_detail_report('get_partner_detail','2026-12-01','2026-12-31',_id=>partner); END IF;
    IF cardinality(public.staff_allowed_city_ids())=(SELECT count(*) FROM public.cities) THEN PERFORM public.mcp_detail_report('get_lucky_draw_detail','2026-12-01','2026-12-31'); END IF;
    IF EXISTS(SELECT 1 FROM mcp_read.experts WHERE masked_phone IS NOT NULL AND masked_phone !~ '^[0-9]{2}XXXXXX[0-9]{2}$') OR EXISTS(SELECT 1 FROM mcp_read.customers WHERE masked_phone IS NOT NULL AND masked_phone !~ '^[0-9]{2}XXXXXX[0-9]{2}$') THEN RAISE EXCEPTION 'Raw phone exposed'; END IF;
    IF EXISTS(SELECT 1 FROM mcp_read.bookings WHERE NOT(city_id=ANY(public.staff_allowed_city_ids()))) THEN RAISE EXCEPTION 'City escaped'; END IF;
   ELSE
    denied:=false;
    BEGIN PERFORM public.mcp_detail_report('list_experts','2026-12-01','2026-12-31'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF NOT denied OR EXISTS(SELECT 1 FROM mcp_read.experts) OR EXISTS(SELECT 1 FROM mcp_read.customers) THEN RAISE EXCEPTION 'Non-admin obtained details'; END IF;
    FOREACH report IN ARRAY ARRAY['get_overview','get_bookings_trend','get_customer_metrics','get_expert_metrics','get_ops_sla','get_finance','get_marketing','get_cancellations','get_support'] LOOP
     IF public.mcp_named_analytics_report(report,'2026-12-01','2026-12-31') IS DISTINCT FROM public.mcp_analytics_report(report,'2026-12-01','2026-12-31') THEN RAISE EXCEPTION 'Non-admin behavior changed %',report; END IF;
    END LOOP;
   END IF;
   denied:=false;
   BEGIN PERFORM public.mcp_detail_report('list_experts','2026-12-01','2026-12-31','00000000-0000-0000-0000-000000000001'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
   IF NOT denied THEN RAISE EXCEPTION 'Forbidden city accepted'; END IF;
   RESET ROLE;
  END LOOP;
  PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
  SET LOCAL ROLE authenticated;
  denied:=false; BEGIN PERFORM public.mcp_detail_report('list_experts','2026-12-01','2026-12-31'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Nonstaff accepted'; END IF;
  RESET ROLE;
  SET LOCAL ROLE anon;
  denied:=false; BEGIN PERFORM public.mcp_detail_report('list_experts','2026-12-01','2026-12-31'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Anonymous accepted'; END IF;
  RESET ROLE;
  RAISE SQLSTATE 'ZX001' USING MESSAGE='detail tests passed; rollback';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'Masking, detail reads, running balances, pagination, non-admin preservation, access and logging checks passed; rolled back';
 END;
 IF (SELECT count(*) FROM public.mcp_detail_access_log)<>before_logs THEN RAISE EXCEPTION 'Test logs persisted'; END IF;
END $$;
