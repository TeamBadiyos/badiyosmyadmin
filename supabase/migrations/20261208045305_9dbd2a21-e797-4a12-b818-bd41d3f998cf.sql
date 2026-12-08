ALTER TABLE public.app_config ADD COLUMN show_contest_in_rewards boolean NOT NULL DEFAULT false;
ALTER TABLE public.segments ADD COLUMN visibility_status text NOT NULL DEFAULT 'live';
CREATE FUNCTION public.segment_visibility_sync() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
IF TG_OP='UPDATE' THEN
 IF NEW.visibility_status IS DISTINCT FROM OLD.visibility_status THEN NEW.is_active := NEW.visibility_status <> 'hidden';
 ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active THEN NEW.visibility_status := CASE WHEN NEW.is_active THEN 'live' ELSE 'hidden' END; END IF;
ELSE NEW.visibility_status := CASE WHEN NEW.is_active THEN NEW.visibility_status ELSE 'hidden' END; END IF;
IF NEW.visibility_status NOT IN ('live','coming_soon','temporarily_stopped','hidden') THEN RAISE EXCEPTION 'Invalid status'; END IF;
RETURN NEW; END $$;
CREATE TRIGGER segment_visibility_sync BEFORE INSERT OR UPDATE ON public.segments FOR EACH ROW EXECUTE FUNCTION public.segment_visibility_sync();
CREATE FUNCTION public.app_visibility_settings() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object('show_contest_in_rewards',coalesce((SELECT show_contest_in_rewards FROM app_config WHERE id=1),false),
 'services',coalesce((SELECT jsonb_agg(jsonb_build_object('service_key',service_key,'city',city,'status',status,'visible',status<>'hidden') ORDER BY city,sort_order) FROM service_flags),'[]'::jsonb),
 'segments',coalesce((SELECT jsonb_agg(jsonb_build_object('slug',slug,'status',CASE WHEN NOT is_active THEN 'hidden' ELSE visibility_status END,'visible',is_active AND visibility_status<>'hidden') ORDER BY rank) FROM segments),'[]'::jsonb)); $$;
REVOKE ALL ON FUNCTION public.app_visibility_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_visibility_settings() TO anon,authenticated,service_role;
CREATE FUNCTION public.staff_set_global_visibility(_service_key text DEFAULT NULL,_status text DEFAULT NULL,_show_contest boolean DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; before_ jsonb;
BEGIN
 IF NOT public.is_active_staff(auth.uid(),ARRAY['super_admin']) THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE='42501'; END IF;
 IF _show_contest IS NOT NULL THEN
 IF _service_key IS NOT NULL OR _status IS NOT NULL THEN RAISE EXCEPTION 'One control at a time'; END IF;
 SELECT to_jsonb(a) INTO before_ FROM app_config a WHERE id=1 FOR UPDATE;
 IF before_ IS NULL THEN RAISE EXCEPTION 'App settings missing'; END IF;
 UPDATE app_config SET show_contest_in_rewards=_show_contest,updated_at=now() WHERE id=1;
 INSERT INTO audit_logs(actor_id,action,target_table,before_state,after_state) VALUES(auth.uid(),'rewards_contest_visibility_change','app_config',jsonb_build_object('show_contest_in_rewards',before_->'show_contest_in_rewards'),jsonb_build_object('show_contest_in_rewards',_show_contest));
 ELSE
 IF _status IS NULL OR _status NOT IN ('live','coming_soon','temporarily_stopped','hidden') THEN RAISE EXCEPTION 'Invalid status'; END IF;
 IF _service_key='clean_parent' THEN
 FOR r IN SELECT * FROM segments WHERE slug='clean' FOR UPDATE LOOP
 UPDATE segments SET visibility_status=_status,is_active=(_status<>'hidden') WHERE id=r.id;
 INSERT INTO audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(auth.uid(),'service_visibility_change','segments',r.id,jsonb_build_object('status',CASE WHEN r.is_active THEN r.visibility_status ELSE 'hidden' END),jsonb_build_object('status',_status,'scope','global'));
 END LOOP;
 ELSIF _service_key IN ('clean','wash','solar','store','food','courier') THEN
 FOR r IN SELECT * FROM service_flags WHERE service_key=_service_key FOR UPDATE LOOP
 UPDATE service_flags SET status=_status,is_active=(_status<>'hidden'),status_updated_at=now(),status_updated_by=auth.uid(),resume_at=NULL WHERE id=r.id;
 INSERT INTO audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(auth.uid(),'service_visibility_change','service_flags',r.id,jsonb_build_object('status',r.status),jsonb_build_object('status',_status,'scope','global'));
 END LOOP;
 IF _service_key IN ('store','courier') THEN
 FOR r IN SELECT * FROM segments WHERE slug=_service_key FOR UPDATE LOOP
 UPDATE segments SET visibility_status=_status,is_active=(_status<>'hidden') WHERE id=r.id;
 INSERT INTO audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(auth.uid(),'service_visibility_change','segments',r.id,jsonb_build_object('is_active',r.is_active),jsonb_build_object('status',_status,'scope','global'));
 END LOOP; END IF;
 ELSE RAISE EXCEPTION 'Unknown service'; END IF;
 END IF;
 RETURN public.app_visibility_settings();
END $$;
REVOKE ALL ON FUNCTION public.staff_set_global_visibility(text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_set_global_visibility(text,text,boolean) TO authenticated,service_role;
GRANT SELECT(show_contest_in_rewards) ON public.app_config TO anon,authenticated;
