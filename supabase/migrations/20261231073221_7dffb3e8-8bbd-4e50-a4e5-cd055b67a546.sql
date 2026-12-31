DO $$ DECLARE definition text; original text; replacement text; BEGIN
SELECT pg_get_functiondef('public.mcp_detail_report(text,date,date,uuid,uuid,text,text,uuid,text,integer,integer)'::regprocedure) INTO definition;
original:='SELECT * FROM mcp_read.experts e WHERE (_city IS NULL OR e.city_id=_city)';
replacement:='SELECT e.*,(SELECT count(*) FROM mcp_read.bookings b WHERE b.expert_id=e.expert_id AND b.status IN (''completed'',''delivered'') AND b.completed_at>=a AND b.completed_at<z AND (_city IS NULL OR b.city_id=_city) AND (_zone IS NULL OR b.zone_id=_zone) AND (_service IS NULL OR b.service=_service)) AS period_jobs,(SELECT coalesce(sum(b.hours),0) FROM mcp_read.bookings b WHERE b.expert_id=e.expert_id AND b.status IN (''completed'',''delivered'') AND b.completed_at>=a AND b.completed_at<z AND (_city IS NULL OR b.city_id=_city) AND (_zone IS NULL OR b.zone_id=_zone) AND (_service IS NULL OR b.service=_service)) AS period_hours,(SELECT avg(b.rating) FROM analytics.orders_v b WHERE b.expert_id=e.expert_id AND b.created_at>=a AND b.created_at<z AND (_city IS NULL OR b.city_id=_city) AND (_zone IS NULL OR b.zone_id=_zone) AND (_service IS NULL OR b.service=_service)) AS period_rating FROM mcp_read.experts e WHERE (_city IS NULL OR e.city_id=_city)';
IF position(original IN definition)=0 THEN RAISE EXCEPTION 'Expected expert directory not found'; END IF;
EXECUTE replace(definition,original,replacement);
END $$;
DO $$ DECLARE uid uuid; output jsonb; BEGIN
SELECT auth_user_id INTO uid FROM public.staff_users WHERE status='active' AND role='super_admin' LIMIT 1;
PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
output:=public.mcp_detail_report('list_experts','2026-12-01','2026-12-31',_search=>'Soni Harishchandra Magar');
IF (output#>>'{data,rows,0,period_jobs}')::int<>53 OR (output#>>'{data,rows,0,period_hours}')::numeric<>77 THEN RAISE EXCEPTION 'Expert date range not applied'; END IF;
output:=public.mcp_detail_report('list_experts','2020-01-01','2020-01-31',_search=>'Soni Harishchandra Magar');
IF (output#>>'{data,rows,0,period_jobs}')::int<>0 OR (output#>>'{data,rows,0,period_hours}')::numeric<>0 THEN RAISE EXCEPTION 'Expert period totals leaked across dates'; END IF;
RESET ROLE;
END $$;