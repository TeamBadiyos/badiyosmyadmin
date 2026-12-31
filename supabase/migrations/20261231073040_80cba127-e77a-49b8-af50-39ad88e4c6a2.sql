DO $$ DECLARE uid uuid; ops uuid; output jsonb; partner uuid; denied boolean; report text; BEGIN
BEGIN
SELECT auth_user_id INTO uid FROM public.staff_users WHERE status='active' AND role='super_admin' LIMIT 1;
PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
IF EXISTS(SELECT 1 FROM mcp_read.expert_ledger v JOIN public.wallet_ledger l ON l.id=v.entry_id WHERE l.adjustment_date IS NOT NULL AND lower(l.reason) NOT LIKE '%tds%' AND lower(l.reason) NOT LIKE '%payout%' AND lower(l.reason) NOT LIKE '%withdraw%' AND lower(l.reason) NOT LIKE '%travel%' AND lower(l.reason) NOT LIKE '%guarantee%' AND lower(l.reason) NOT LIKE 'booking payout:%' AND lower(l.reason) NOT LIKE 'courier_order:%' AND lower(l.reason) NOT LIKE 'booking_cancel_fee:%' AND v.category<>'adjustment') THEN RAISE EXCEPTION 'Dated manual adjustment misclassified'; END IF;
IF EXISTS(SELECT 1 FROM mcp_read.expert_ledger v JOIN public.wallet_ledger l ON l.id=v.entry_id WHERE l.adjustment_date IS NULL AND lower(l.reason) ~ '^reward: weekly bonus [0-9]+ hours$' AND v.category<>('weekly_bonus_'||substring(lower(l.reason) FROM '([0-9]+) hours$')||'_hours')) THEN RAISE EXCEPTION 'Weekly bonus threshold lost'; END IF;
output:=public.mcp_detail_report('get_expert_statement','2026-12-01','2026-12-31',_id=>'d5465406-5dee-488a-9bc0-dac644d3b89c',_limit=>1000);
IF (output->>'total_rows')::int<>87 OR (output#>>'{data,opening_balance}')::numeric<>2060 OR (output#>>'{data,closing_balance}')::numeric<>2480 THEN RAISE EXCEPTION 'December statement changed'; END IF;
IF (output#>>'{data,jobs}')::int<>53 OR (output#>>'{data,hours_worked}')::numeric<>77 THEN RAISE EXCEPTION 'December job/hour totals changed'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(output#>'{data,entries}') e WHERE e->>'category'='penalty_other_debit') THEN RAISE EXCEPTION 'Selected manual adjustment incorrectly labelled penalty'; END IF;
SELECT partner_id INTO partner FROM mcp_read.partners LIMIT 1;
IF partner IS NOT NULL THEN output:=public.mcp_detail_report('get_partner_detail','2026-12-01','2026-12-31',_id=>partner,_limit=>1); IF NOT(output->'data' ? 'commission_total_rows') OR output->>'has_more' IS NULL THEN RAISE EXCEPTION 'Partner pagination missing'; END IF; END IF;
IF cardinality(public.staff_allowed_city_ids())=(SELECT count(*) FROM public.cities) THEN output:=public.mcp_detail_report('get_lucky_draw_detail','2026-12-01','2026-12-31',_limit=>1); IF NOT(output->'data' ? 'winner_total_rows') OR output->>'has_more' IS NULL THEN RAISE EXCEPTION 'Lucky Draw pagination missing'; END IF; END IF;
RESET ROLE;
SELECT auth_user_id INTO ops FROM public.staff_users WHERE status='active' AND role='ops_manager' LIMIT 1;
IF ops IS NOT NULL THEN
 UPDATE public.staff_users SET role='area_partner' WHERE auth_user_id=ops;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',ops,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 denied:=false; BEGIN PERFORM public.mcp_detail_report('list_experts','2026-12-01','2026-12-31'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied OR EXISTS(SELECT 1 FROM mcp_read.experts) OR EXISTS(SELECT 1 FROM mcp_read.customers) OR EXISTS(SELECT 1 FROM mcp_read.partners) THEN RAISE EXCEPTION 'Area Partner named detail escape'; END IF;
 FOREACH report IN ARRAY ARRAY['get_overview','get_bookings_trend','get_customer_metrics','get_expert_metrics','get_ops_sla','get_finance','get_marketing','get_cancellations','get_support'] LOOP
 IF public.mcp_named_analytics_report(report,'2026-12-01','2026-12-31') IS DISTINCT FROM public.mcp_analytics_report(report,'2026-12-01','2026-12-31') THEN RAISE EXCEPTION 'Area Partner report changed %',report; END IF;
 END LOOP;
 RESET ROLE;
END IF;
RAISE SQLSTATE 'ZX001' USING MESSAGE='Final detail rules passed; rollback';
EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'Final statement, manual adjustments, bonus categories, partner/Lucky Draw pagination and Area Partner checks passed; all test changes rolled back'; END;
END $$;