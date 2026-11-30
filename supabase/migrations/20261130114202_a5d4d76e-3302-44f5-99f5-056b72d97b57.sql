ALTER TABLE bookings ADD COLUMN IF NOT EXISTS solar_payout_percent numeric;
UPDATE city_ops_settings SET value='70' WHERE key='solar_expert_percent';
UPDATE city_price_options cp SET expert_payout=round(cp.customer_price*0.7,2),partner_commission=0,is_active=true WHERE cp.price_option_id IN ('51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','51f2c484-cb70-4bfa-8d09-d8574a8e3ae2','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3');
UPDATE service_price_options SET expert_payout=round(customer_price*0.7,2),partner_commission=0,is_active=true WHERE service_id='17966c34-1360-4d34-91ca-2a2b95baf841';
CREATE OR REPLACE FUNCTION public.solar_booking_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE w record; t timestamptz; m int; base_ numeric; rate_ numeric; g text;
BEGIN
g:=booking_capacity_group(NEW.service_category_id,NEW.service_label); IF g<>'solar' THEN RETURN NEW; END IF;
IF TG_OP='UPDATE' THEN
 IF OLD.solar_system_kw IS DISTINCT FROM NEW.solar_system_kw OR OLD.solar_payout_percent IS DISTINCT FROM NEW.solar_payout_percent OR OLD.price_option_id IS DISTINCT FROM NEW.price_option_id THEN RAISE EXCEPTION 'Solar price and payout snapshots cannot change'; END IF;
 RETURN NEW;
END IF;
IF coalesce(NEW.slot_type,'')<>'scheduled' OR NEW.scheduled_date IS NULL THEN RAISE EXCEPTION 'Clean Solar supports scheduled bookings only'; END IF;
t:=slot_start_ist(NEW.scheduled_date,NEW.scheduled_time_slot);
IF t IS NULL OR extract(minute FROM t AT TIME ZONE 'Asia/Kolkata')<>0 THEN RAISE EXCEPTION 'Clean Solar requires an hourly slot'; END IF;
SELECT * INTO w FROM slot_window('solar',NEW.city_id,NEW.scheduled_date);
m:=extract(hour FROM t AT TIME ZONE 'Asia/Kolkata')::int*60;
IF m NOT BETWEEN w.first_min AND w.last_min THEN RAISE EXCEPTION 'Solar slot is outside opening hours'; END IF;
IF NEW.price_option_id='51f2c484-cb70-4bfa-8d09-d8574a8e3ae3' THEN
 IF NEW.solar_system_kw IS NULL OR NEW.solar_system_kw<=5 OR NEW.solar_system_kw>1000 THEN RAISE EXCEPTION 'Enter system size above 5 kW'; END IF;
 rate_:=(city_opt(NEW.price_option_id,NEW.city_id)).customer_price;
 base_:=(city_opt('51f2c484-cb70-4bfa-8d09-d8574a8e3ae2',NEW.city_id)).customer_price;
 NEW.price:=round(base_+rate_*(NEW.solar_system_kw-5),2);
ELSE
 NEW.solar_system_kw:=CASE WHEN NEW.price_option_id='51f2c484-cb70-4bfa-8d09-d8574a8e3ae1' THEN 3 ELSE 5 END;
END IF;
NEW.solar_payout_percent:=city_ops_num(NEW.city_id,'solar_payout_percent',70);
IF coalesce(NEW.is_training,false) THEN NEW.price:=0; END IF;
NEW.gst_amount:=round(NEW.price*NEW.gst_percent/100,2); NEW.total_amount:=NEW.price+NEW.gst_amount;
RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.solar_booking_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER trg_y_solar_price BEFORE INSERT OR UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION solar_booking_guard();
CREATE OR REPLACE FUNCTION public.solar_assignment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF booking_capacity_group(NEW.service_category_id,NEW.service_label)='solar' AND NEW.assigned_expert_id IS NOT NULL AND NOT expert_matches_group(NEW.assigned_expert_id,'solar') THEN RAISE EXCEPTION 'Only Solar-skilled experts can be assigned'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.solar_assignment_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER z_solar_assignment_guard BEFORE INSERT OR UPDATE OF assigned_expert_id ON bookings FOR EACH ROW EXECUTE FUNCTION solar_assignment_guard();
DO $patch$ DECLARE s text; BEGIN
s:=pg_get_functiondef('public.bookings_snapshot_commission()'::regprocedure);
s:=replace(s,$a$IF NEW.price_option_id IS NOT NULL THEN$a$,$a$IF public.booking_capacity_group(NEW.service_category_id,NEW.service_label)='solar' THEN
 NEW.snapshot_expert_payout:=round(NEW.price*NEW.solar_payout_percent/100,2); NEW.snapshot_partner_payout:=0;
 NEW.snapshot_hq_share:=NEW.price-NEW.snapshot_expert_payout;
 NEW.snapshot_hourly_rate:=round(NEW.snapshot_expert_payout/greatest(coalesce(NEW.service_duration_minutes,60)::numeric/60,1.0/60),2); NEW.commission_rule_id:=NULL; RETURN NEW;
 END IF; IF NEW.price_option_id IS NOT NULL THEN$a$); EXECUTE s;
s:=pg_get_functiondef('public.resolve_booking_payouts(uuid)'::regprocedure);
s:=replace(s,$a$IF _b.price_option_id IS NOT NULL THEN$a$,$a$IF public.booking_capacity_group(_b.service_category_id,_b.service_label)='solar' THEN
 SELECT coalesce(sum(a.expert_pay_delta),0) INTO _adj FROM public.booking_time_adjustments a WHERE a.booking_id=_booking_id;
 RETURN QUERY SELECT greatest(coalesce(_b.snapshot_expert_payout,0)+_adj,0),0::numeric; RETURN;
 END IF; IF _b.price_option_id IS NOT NULL THEN$a$); EXECUTE s;
s:=pg_get_functiondef('public.service_slot_allowed(text,date,text,integer,uuid)'::regprocedure);
s:=replace(s,$a$if start_t < hr.open_time or end_t > hr.close_time then$a$,$a$if start_t < hr.open_time or (CASE WHEN _service_key='solar' THEN start_t > hr.close_time ELSE end_t > hr.close_time END) then$a$); EXECUTE s;
s:=pg_get_functiondef('public.slot_is_fully_booked(text,date,text,integer,uuid)'::regprocedure);
s:=replace(s,$a$'slot_capacity_enabled'$a$,$a$CASE WHEN _g='solar' THEN 'solar_slot_capacity_enabled' ELSE 'slot_capacity_enabled' END$a$); EXECUTE s;
s:=pg_get_functiondef('public.list_fully_booked_slots(text,date,date,uuid)'::regprocedure);
s:=replace(s,$a$'slot_capacity_enabled'$a$,$a$CASE WHEN _g='solar' THEN 'solar_slot_capacity_enabled' ELSE 'slot_capacity_enabled' END$a$);
s:=replace(s,$a$_step := public.slot_step(_cid);$a$,$a$_step := CASE WHEN _g='solar' THEN 60 ELSE public.slot_step(_cid) END;$a$); EXECUTE s;
END $patch$;
-- Shared dashboard aggregations keep their existing role and city-scope owners.
DO $patch$ DECLARE r record; s text; BEGIN
FOR r IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('staff_dashboard_overview','staff_dashboard_money','staff_dashboard_drill') LOOP
s:=pg_get_functiondef(r.oid);
s:=replace(s,$a$ARRAY['clean','wash']$a$,$a$ARRAY['clean','wash','solar']$a$);
s:=replace(s,$a$CASE WHEN _g='clean' THEN 'maid' ELSE 'wash' END$a$,$a$CASE WHEN _g='solar' THEN 'solar' WHEN _g='clean' THEN 'maid' ELSE 'wash' END$a$);
s:=replace(s,$a$CASE WHEN public.booking_capacity_group(b.service_category_id, b.service_label)='clean' THEN 'maid' ELSE 'wash' END$a$,$a$CASE WHEN public.booking_capacity_group(b.service_category_id,b.service_label)='solar' THEN 'solar' WHEN public.booking_capacity_group(b.service_category_id, b.service_label)='clean' THEN 'maid' ELSE 'wash' END$a$);
EXECUTE s; END LOOP; END $patch$;
CREATE OR REPLACE FUNCTION public.staff_solar_settings(_city_id uuid,_patch jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE prev jsonb; k text; v text; p record; eff numeric; rr jsonb; pct numeric; old_prices jsonb;
BEGIN
IF NOT staff_can_city(_city_id) OR NOT is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager']) THEN RAISE EXCEPTION 'Forbidden'; END IF;
IF _patch IS NOT NULL THEN
 IF NOT is_active_staff(auth.uid(),ARRAY['super_admin']) THEN RAISE EXCEPTION 'Only Super Admin can change Solar settings'; END IF;
 PERFORM 1 FROM service_flags WHERE city_id=_city_id AND service_key='solar' FOR UPDATE;
 SELECT jsonb_build_object('settings',(SELECT jsonb_object_agg(key,value) FROM city_ops_settings WHERE city_id=_city_id AND key LIKE 'solar_%'),'prices',(SELECT jsonb_agg(to_jsonb(cp)) FROM city_price_options cp JOIN service_price_options o ON cp.price_option_id=o.id WHERE cp.city_id=_city_id AND o.service_id='17966c34-1360-4d34-91ca-2a2b95baf841'),'flag',(SELECT to_jsonb(f) FROM service_flags f WHERE f.city_id=_city_id AND f.service_key='solar')) INTO prev;
 FOR k,v IN SELECT * FROM jsonb_each_text(coalesce(_patch->'settings','{}')) LOOP
 IF k NOT IN ('solar_requirements','solar_payout_percent','solar_slot_capacity_enabled','solar_default_slot_capacity','solar_band_morning_end','solar_band_day_end','solar_last_slot_before_close_minutes','solar_auto_cancel_minutes') THEN RAISE EXCEPTION 'Unknown Solar setting'; END IF;
 IF k='solar_requirements' THEN rr:=v::jsonb; IF jsonb_typeof(rr)<>'array' OR jsonb_array_length(rr)>15 OR EXISTS(SELECT 1 FROM jsonb_array_elements(rr) x WHERE jsonb_typeof(x)<>'string' OR length(btrim(x#>>'{}')) NOT BETWEEN 1 AND 240) THEN RAISE EXCEPTION 'Requirements must have up to 15 nonempty lines'; END IF;
 ELSE IF v::numeric<0 OR v::numeric>1440 THEN RAISE EXCEPTION 'Invalid setting value'; END IF; END IF;
 IF k='solar_payout_percent' AND v::numeric NOT BETWEEN 0.01 AND 100 THEN RAISE EXCEPTION 'Payout must be greater than 0 and at most 100%%'; END IF;
 IF k='solar_default_slot_capacity' AND (v::numeric<>trunc(v::numeric) OR v::numeric>500) THEN RAISE EXCEPTION 'Capacity must be a whole number 0–500'; END IF;
 IF k='solar_slot_capacity_enabled' AND v NOT IN ('0','1') THEN RAISE EXCEPTION 'Invalid capacity switch'; END IF;
 INSERT INTO city_ops_settings(city_id,key,value,updated_at,updated_by) VALUES(_city_id,k,v,now(),auth.uid()) ON CONFLICT(city_id,key) DO UPDATE SET value=excluded.value,updated_at=now(),updated_by=auth.uid();
 END LOOP;
 pct:=city_ops_num(_city_id,'solar_payout_percent',70);
 FOR p IN SELECT * FROM jsonb_to_recordset(coalesce(_patch->'prices','[]')) AS x(id uuid,mrp numeric,offer numeric,offer_on boolean) LOOP
 IF p.id NOT IN ('51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','51f2c484-cb70-4bfa-8d09-d8574a8e3ae2','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3') OR p.mrp IS NULL OR p.offer IS NULL OR p.mrp<=0 OR p.offer<=0 OR p.offer>p.mrp OR p.mrp>100000 THEN RAISE EXCEPTION 'Invalid Solar price'; END IF;
 eff:=CASE WHEN coalesce(p.offer_on,false) THEN p.offer ELSE p.mrp END;
 UPDATE city_price_options SET customer_price=eff,strikethrough_price=p.mrp,offer_price=p.offer,offer_enabled=coalesce(p.offer_on,false),expert_payout=round(eff*pct/100,2),partner_commission=0,is_active=true,updated_at=now() WHERE city_id=_city_id AND price_option_id=p.id;
 END LOOP;
 UPDATE city_price_options SET expert_payout=round(customer_price*pct/100,2),partner_commission=0,updated_at=now() WHERE city_id=_city_id AND price_option_id IN ('51f2c484-cb70-4bfa-8d09-d8574a8e3ae1','51f2c484-cb70-4bfa-8d09-d8574a8e3ae2','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3');
 IF _patch ? 'status' THEN IF _patch->>'status' NOT IN ('live','coming_soon') THEN RAISE EXCEPTION 'Invalid Solar status'; END IF; UPDATE service_flags SET status=_patch->>'status',status_updated_at=now(),status_updated_by=auth.uid(),updated_at=now() WHERE city_id=_city_id AND service_key='solar'; END IF;
 IF _patch ? 'enabled' THEN UPDATE service_flags SET is_active=(_patch->>'enabled')::boolean,updated_at=now() WHERE city_id=_city_id AND service_key='solar'; END IF;
 INSERT INTO audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(auth.uid(),'solar_settings_update','service_flags',_city_id,prev,_patch);
END IF;
RETURN jsonb_build_object('canEdit',is_active_staff(auth.uid(),ARRAY['super_admin']),'settings',(SELECT jsonb_object_agg(key,value) FROM city_ops_settings WHERE city_id=_city_id AND key LIKE 'solar_%'),'flag',(SELECT to_jsonb(f) FROM service_flags f WHERE f.city_id=_city_id AND f.service_key='solar'),'prices',(SELECT jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'mrp',cp.strikethrough_price,'offer',coalesce(cp.offer_price,cp.customer_price),'offer_on',cp.offer_enabled,'price',cp.customer_price,'active',cp.is_active) ORDER BY o.display_order) FROM service_price_options o JOIN city_price_options cp ON cp.price_option_id=o.id AND cp.city_id=_city_id WHERE o.service_id='17966c34-1360-4d34-91ca-2a2b95baf841'));
END $$;
REVOKE ALL ON FUNCTION public.staff_solar_settings(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_solar_settings(uuid,jsonb) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.app_solar_quote(_city_id uuid,_system_kw numeric) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE opt uuid; p numeric; gst numeric; ep numeric; cid uuid:=coalesce(_city_id,default_city_id());
BEGIN
IF _system_kw IS NULL OR _system_kw<=0 OR _system_kw>1000 THEN RAISE EXCEPTION 'Invalid system size'; END IF;
opt:=CASE WHEN _system_kw<=3 THEN '51f2c484-cb70-4bfa-8d09-d8574a8e3ae1'::uuid WHEN _system_kw<=5 THEN '51f2c484-cb70-4bfa-8d09-d8574a8e3ae2'::uuid ELSE '51f2c484-cb70-4bfa-8d09-d8574a8e3ae3'::uuid END;
IF NOT (city_opt(opt,cid)).is_active THEN RAISE EXCEPTION 'Solar is not available in this city'; END IF;
p:=(city_opt(opt,cid)).customer_price;
IF _system_kw>5 THEN p:=(city_opt('51f2c484-cb70-4bfa-8d09-d8574a8e3ae2',cid)).customer_price+p*(_system_kw-5); END IF;
p:=round(p,2); gst:=booking_gst_percent('dcbc05f7-495d-4bf7-8d2a-d5b21297b582'); ep:=round(p*city_ops_num(cid,'solar_payout_percent',70)/100,2);
RETURN jsonb_build_object('service_key','solar','price_option_id',opt,'solar_system_kw',_system_kw,'price',p,'gst_rate',gst,'gst_amount',round(p*gst/100,2),'total',p+round(p*gst/100,2),'scheduled_only',true);
END $$;
REVOKE ALL ON FUNCTION public.app_solar_quote(uuid,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_solar_quote(uuid,numeric) TO anon,authenticated,service_role;