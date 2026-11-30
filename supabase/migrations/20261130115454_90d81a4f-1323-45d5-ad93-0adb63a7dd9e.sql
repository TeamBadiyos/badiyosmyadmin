DO $patch$ DECLARE s text; BEGIN
s:=pg_get_functiondef('public.solar_booking_guard()'::regprocedure);
s:=replace(s,$a$IF (NEW.price_option_id IN ('51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','51f2c484-cb70-4bfa-8d09-d8574a8e3ae2','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3')) IS DISTINCT FROM$a$,$a$IF coalesce(NEW.price_option_id IN ('51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','51f2c484-cb70-4bfa-8d09-d8574a8e3ae2','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3'),false) IS DISTINCT FROM$a$);
s:=replace(s,$a$NEW.solar_payout_percent:=city_ops_num$a$,$a$IF NEW.price_option_id='51f2c484-cb70-4bfa-8d09-d8574a8e3ae2' AND NEW.solar_system_kw<=3 THEN RAISE EXCEPTION 'System size does not match the selected tier'; END IF; NEW.solar_payout_percent:=city_ops_num$a$); EXECUTE s;
END $patch$;