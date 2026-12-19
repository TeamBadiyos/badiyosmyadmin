DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.staff_lucky_draw_coupon_status(uuid)'::regprocedure) INTO d;
 EXECUTE replace(d,'''person_key'',a.person_key','''person_key'',CASE WHEN public.is_active_staff(auth.uid(),ARRAY[''super_admin'']) THEN a.person_key ELSE public.mask_phone(a.person_key) END');
 SELECT pg_get_functiondef('public.staff_customer_map_pins(uuid,uuid,numeric,numeric,numeric,numeric,text)'::regprocedure) INTO d;
 d:=replace(d,'coalesce(b.booking_lat,a.latitude) lat,coalesce(b.booking_lng,a.longitude) lng','CASE WHEN b.booking_lat IS NOT NULL AND b.booking_lng IS NOT NULL THEN b.booking_lat ELSE a.latitude END lat,CASE WHEN b.booking_lat IS NOT NULL AND b.booking_lng IS NOT NULL THEN b.booking_lng ELSE a.longitude END lng');
 d:=replace(d,'coalesce(m.delivery_lat,a.latitude),coalesce(m.delivery_lng,a.longitude)','CASE WHEN m.delivery_lat IS NOT NULL AND m.delivery_lng IS NOT NULL THEN m.delivery_lat ELSE a.latitude END,CASE WHEN m.delivery_lat IS NOT NULL AND m.delivery_lng IS NOT NULL THEN m.delivery_lng ELSE a.longitude END'); EXECUTE d;
END $$;