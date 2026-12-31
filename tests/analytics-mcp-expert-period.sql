-- Expert directories remain complete, while period jobs/hours change with the dates.
DO $$ DECLARE uid uuid; eid uuid; output jsonb; row_value jsonb; expected_jobs bigint; expected_hours numeric; BEGIN
BEGIN
SELECT auth_user_id INTO uid FROM public.staff_users WHERE status='active' AND role='super_admin' LIMIT 1;
PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
output:=public.mcp_detail_report('list_experts','2026-12-01','2026-12-31',_limit=>1000);
FOR row_value IN SELECT value FROM jsonb_array_elements(output#>'{data,rows}') LOOP
 eid:=(row_value->>'expert_id')::uuid;
 SELECT count(*),coalesce(sum(hours),0) INTO expected_jobs,expected_hours FROM mcp_read.bookings WHERE expert_id=eid AND status IN ('completed','delivered') AND completed_at>='2026-12-01 00:00+05:30' AND completed_at<'2027-01-01 00:00+05:30';
 IF (row_value->>'period_jobs')::bigint<>expected_jobs OR (row_value->>'period_hours')::numeric<>expected_hours THEN RAISE EXCEPTION 'Incorrect date-filtered expert jobs/hours'; END IF;
END LOOP;
RESET ROLE;
RAISE SQLSTATE 'ZX001' USING MESSAGE='Expert period checks passed; rollback';
EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'Expert period checks passed; rolled back'; END;
END $$;
