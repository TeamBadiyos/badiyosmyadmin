DO $repair$
DECLARE d text; n text;
BEGIN
 d := pg_get_functiondef('public.lucky_draw_booking_coupon_guard()'::regprocedure);
 n := replace(d,'coalesce(NEW.service_duration_minutes,round(NEW.duration_hours*60)::int)','NEW.service_duration_minutes');
 IF n=d THEN RAISE EXCEPTION 'Expected duration reference missing; no changes applied'; END IF;
 EXECUTE n;
END $repair$;