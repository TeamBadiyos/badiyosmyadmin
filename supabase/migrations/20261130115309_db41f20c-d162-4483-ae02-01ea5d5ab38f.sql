DO $patch$ DECLARE s text; BEGIN
s:=pg_get_functiondef('public.staff_partner_generate_payout(date,date,text)'::regprocedure);
s:=replace(s,$a$AND (sc.name='Auto Care' OR sg.slug='clean')$a$,$a$AND (sc.name='Auto Care' OR sg.slug='clean') AND sc.slug NOT LIKE 'solar-cleaning%'$a$); EXECUTE s;
s:=pg_get_functiondef('public.staff_set_city_ops(uuid,jsonb)'::regprocedure);
s:=replace(s,$a$FOR k, v IN SELECT * FROM jsonb_each_text(_values) LOOP$a$,$a$IF EXISTS(SELECT 1 FROM jsonb_object_keys(_values) k WHERE k LIKE 'solar_%') AND NOT public.is_active_staff(auth.uid(),ARRAY['super_admin']) THEN RAISE EXCEPTION 'Only Super Admin can change Solar settings'; END IF; FOR k, v IN SELECT * FROM jsonb_each_text(_values) LOOP$a$); EXECUTE s;
s:=pg_get_functiondef('public.solar_booking_guard()'::regprocedure);
s:=replace(s,$a$g:=booking_capacity_group(NEW.service_category_id,NEW.service_label); IF g<>'solar' THEN RETURN NEW; END IF;$a$,$a$g:=booking_capacity_group(NEW.service_category_id,NEW.service_label);
IF TG_OP='UPDATE' AND public.booking_capacity_group(OLD.service_category_id,OLD.service_label)='solar' AND g<>'solar' THEN RAISE EXCEPTION 'Solar service cannot change after booking'; END IF;
IF (NEW.price_option_id IN ('51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','51f2c484-cb70-4bfa-8d09-d8574a8e3ae2','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3')) IS DISTINCT FROM (g='solar') THEN RAISE EXCEPTION 'Solar category and option must match'; END IF;
IF g<>'solar' THEN RETURN NEW; END IF;$a$);
s:=replace(s,$a$NEW.solar_system_kw:=CASE WHEN NEW.price_option_id='51f2c484-cb70-4bfa-8d09-d8574a8e3ae1' THEN 3 ELSE 5 END;$a$,$a$NEW.solar_system_kw:=coalesce(NEW.solar_system_kw,CASE WHEN NEW.price_option_id='51f2c484-cb70-4bfa-8d09-d8574a8e3ae1' THEN 3 ELSE 5 END);
 IF NEW.solar_system_kw<=0 OR NEW.solar_system_kw>(CASE WHEN NEW.price_option_id='51f2c484-cb70-4bfa-8d09-d8574a8e3ae1' THEN 3 ELSE 5 END) THEN RAISE EXCEPTION 'System size exceeds the selected tier'; END IF;$a$); EXECUTE s;
END $patch$;