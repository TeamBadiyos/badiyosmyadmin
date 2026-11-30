-- Intentionally public price-only quote, never customer or expert data.
COMMENT ON FUNCTION public.app_solar_quote(uuid,numeric) IS 'Intentional public catalogue quote. Returns only Solar price/GST, option ID and selected system size; no private data. SECURITY DEFINER is required because internal pricing helpers are not public.';
COMMENT ON FUNCTION public.staff_solar_settings(uuid,jsonb) IS 'Authenticated staff-only settings. Validates active staff and allowed city; Super Admin alone may write. Every write is audited and serialized by flag lock.';
DO $patch$ DECLARE s text; r record; BEGIN
s:=pg_get_functiondef('public.app_solar_quote(uuid,numeric)'::regprocedure);
s:=replace(s,$a$'gst_amount',round(p*gst/100,2),'total',p+round(p*gst/100,2)$a$,$a$'gst_amount',round(p+p*gst/100)-p,'total',round(p+p*gst/100)$a$); EXECUTE s;
s:=pg_get_functiondef('public.app_create_booking_wallet(jsonb)'::regprocedure);
s:=replace(s,$a$-- Lock the customer's wallet across coupon validation, booking and payment.$a$,$a$IF public.booking_capacity_group(_category,_payload->>'service_label')='solar' THEN _price:=(public.app_solar_quote(_city,coalesce(nullif(_payload->>'solar_system_kw','')::numeric,CASE WHEN _option='51f2c484-cb70-4bfa-8d09-d8574a8e3ae1' THEN 3 WHEN _option='51f2c484-cb70-4bfa-8d09-d8574a8e3ae2' THEN 5 END))->>'price')::numeric; END IF;
-- Lock the customer's wallet across coupon validation, booking and payment.$a$); EXECUTE s;
s:=pg_get_functiondef('public.app_booking_quote(uuid,uuid)'::regprocedure);
s:=replace(s,$a$if p is null then$a$,$a$IF _price_option_id='51f2c484-cb70-4bfa-8d09-d8574a8e3ae3' THEN RAISE EXCEPTION 'Use app_solar_quote with the selected system size'; END IF; if p is null then$a$); EXECUTE s;
s:=pg_get_functiondef('public.slot_window(text,uuid,date)'::regprocedure);
s:=replace(s,$a$RETURN NEXT;$a$,$a$IF _k='solar' THEN first_min:=ceil(first_min/60.0)::int*60; last_min:=floor(last_min/60.0)::int*60; END IF; RETURN NEXT;$a$); EXECUTE s;
FOR r IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('broadcast_booking_to_experts','claim_booking_as_expert','get_eligible_experts_for_booking','rebroadcast_open_bookings') LOOP
 s:=pg_get_functiondef(r.oid);
 s:=replace(s,$a$ps.service_category_id = b.service_category_id$a$,$a$(ps.service_category_id = b.service_category_id OR (public.booking_capacity_group(b.service_category_id,b.service_label)='solar' AND EXISTS(SELECT 1 FROM public.service_categories solar_sc WHERE solar_sc.id=ps.service_category_id AND solar_sc.slug LIKE 'solar-cleaning%')))$a$);
 s:=replace(s,$a$ps.service_category_id = v_cat$a$,$a$(ps.service_category_id = v_cat OR (public.booking_capacity_group(v_cat,NULL)='solar' AND EXISTS(SELECT 1 FROM public.service_categories solar_sc WHERE solar_sc.id=ps.service_category_id AND solar_sc.slug LIKE 'solar-cleaning%')))$a$);
 EXECUTE s;
END LOOP;
-- Add only Solar keys to the existing validated city-setting API.
s:=pg_get_functiondef('public.city_ops_keys()'::regprocedure);
s:=replace(s,$a$SELECT ARRAY[$a$,$a$SELECT ARRAY['solar_slot_step_minutes','solar_last_slot_before_close_minutes','solar_default_slot_capacity','solar_slot_capacity_enabled','solar_band_morning_end','solar_band_day_end','solar_auto_cancel_minutes','solar_requirements','solar_payout_percent','solar_cancel_fee_percent','solar_no_refund_after_arrived','solar_cancel_policy',$a$); EXECUTE s;
END $patch$;
-- A Solar default lives in the same versioned app-content storage, not a second system.
INSERT INTO homepage_sections(section_type,display_order,is_active,payload,city_id,updated_at)
SELECT 'solar_content',0,true,jsonb_build_object(
'hero',jsonb_build_object('heading','Clean Solar','heading_mr','सोलर सफाई','subline','Solar panel cleaning','subline_mr','सोलर पॅनल स्वच्छता','button','Schedule cleaning','button_mr','वेळ निवडा','card_title','Clean Solar','card_title_mr','सोलर सफाई','bg_color','#222831','image_url',null),
'cards',jsonb_build_array(
jsonb_build_object('title','Up to 3 kW','title_mr','३ kW पर्यंत','image_url',null,'included','[]'::jsonb,'not_included','[]'::jsonb,'enabled',true,'price_option_id','51f2c484-cb70-4bfa-8d09-d8574a8e3ae1'),
jsonb_build_object('title','Up to 5 kW','title_mr','५ kW पर्यंत','image_url',null,'included','[]'::jsonb,'not_included','[]'::jsonb,'enabled',true,'price_option_id','51f2c484-cb70-4bfa-8d09-d8574a8e3ae2'),
jsonb_build_object('title','Above 5 kW','title_mr','५ kW पेक्षा जास्त','image_url',null,'included','[]'::jsonb,'not_included','[]'::jsonb,'enabled',true,'price_option_id','51f2c484-cb70-4bfa-8d09-d8574a8e3ae3')),
'options','{}'::jsonb,'details',jsonb_build_object('included_title','The expert will do','included_title_mr','एक्सपर्ट हे करेल','excluded_title','Not included','excluded_title_mr','यात समाविष्ट नाही','note','Chhat pe paani ka connection · Bijli ka point (electric point) · Stool / seedhi (ladder)','note_mr','पाणी, विजेचा पॉइंट आणि शिडीची सोय ठेवा','note_icon','water')),
NULL,now() WHERE NOT EXISTS(SELECT 1 FROM homepage_sections WHERE section_type='solar_content' AND city_id IS NULL);
INSERT INTO audit_logs(actor_id,action,target_table,target_id,after_state) SELECT auth_user_id,'solar_initial_payout_config','services','17966c34-1360-4d34-91ca-2a2b95baf841',jsonb_build_object('expert_percent',70,'partner_percent',0,'effective_on_new_bookings',true) FROM staff_users WHERE role='super_admin' AND status='active' ORDER BY created_at LIMIT 1;