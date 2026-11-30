DO $change$
DECLARE definition text; actor uuid; before_taxes jsonb;
BEGIN
 SELECT auth_user_id INTO actor FROM public.staff_users WHERE role='super_admin' AND status='active' ORDER BY created_at LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Active Super Admin required for audit'; END IF;
 SELECT jsonb_agg(to_jsonb(t) ORDER BY key) INTO before_taxes FROM public.tax_settings t;
 IF EXISTS(SELECT 1 FROM public.tax_settings WHERE key='solar_gst') THEN RAISE EXCEPTION 'Solar tax row already exists; inspect before proceeding'; END IF;
 INSERT INTO public.tax_settings(key,label,rate_pct,is_active,updated_by) VALUES('solar_gst','Clean Solar GST',18,true,actor);
 definition:=pg_get_functiondef('public.booking_gst_percent(uuid)'::regprocedure);
 IF position($old$when slug LIKE 'solar-cleaning%' then 'wash_gst'$old$ IN definition)=0 THEN RAISE EXCEPTION 'Solar GST lookup changed; patch aborted'; END IF;
 definition:=replace(definition,$old$when slug LIKE 'solar-cleaning%' then 'wash_gst'$old$,$new$when slug LIKE 'solar-cleaning%' then 'solar_gst'$new$);
 EXECUTE definition;
 IF before_taxes IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY key) FROM public.tax_settings t WHERE key<>'solar_gst') THEN RAISE EXCEPTION 'Other taxes changed'; END IF;
 INSERT INTO public.audit_logs(actor_id,action,target_table,before_state,after_state) VALUES(actor,'solar_tax_separated','tax_settings',NULL,jsonb_build_object('key','solar_gst','label','Clean Solar GST','rate_pct',18,'is_active',true,'checkout_lookup','solar_gst'));
END $change$;