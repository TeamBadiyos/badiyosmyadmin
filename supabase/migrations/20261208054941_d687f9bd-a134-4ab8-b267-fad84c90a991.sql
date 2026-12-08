ALTER TABLE public.service_flags ADD COLUMN show_in_command_center boolean NOT NULL DEFAULT true;
CREATE OR REPLACE FUNCTION public.staff_cc_service_visibility() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM staff_users WHERE auth_user_id=auth.uid() AND status='active') THEN RAISE EXCEPTION 'Active staff only' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('service_key',f.service_key,'city_id',f.city_id,'show_in_command_center',f.show_in_command_center) ORDER BY f.service_key),'[]'::jsonb) FROM service_flags f WHERE f.city_id=ANY(public.staff_allowed_city_ids()) AND (NOT EXISTS(SELECT 1 FROM staff_view_city v WHERE v.auth_user_id=auth.uid() AND v.city_id IS NOT NULL) OR f.city_id=(SELECT city_id FROM staff_view_city WHERE auth_user_id=auth.uid())));
END $$;
REVOKE ALL ON FUNCTION public.staff_cc_service_visibility() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_cc_service_visibility() TO authenticated;
CREATE OR REPLACE FUNCTION public.staff_set_cc_service_visibility(_service_key text,_show boolean,_staff_uid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; n integer:=0;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS(SELECT 1 FROM staff_users WHERE auth_user_id=_staff_uid AND status='active' AND role='super_admin') THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE='42501'; END IF;
 IF _show IS NULL OR _service_key NOT IN ('clean_parent','clean','wash','solar','store','food','courier') OR _service_key IS NULL THEN RAISE EXCEPTION 'Invalid control'; END IF;
 FOR r IN SELECT * FROM service_flags WHERE service_key=_service_key OR (_service_key='clean_parent' AND service_key IN ('clean','wash','solar')) ORDER BY id FOR UPDATE LOOP
  n:=n+1;
  UPDATE service_flags SET show_in_command_center=_show,updated_at=now() WHERE id=r.id;
  INSERT INTO audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(_staff_uid,'cc_service_visibility_change','service_flags',r.id,jsonb_build_object('show_in_command_center',r.show_in_command_center),jsonb_build_object('show_in_command_center',_show,'scope','global'));
 END LOOP;
 IF n=0 THEN RAISE EXCEPTION 'Service settings missing'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.staff_set_cc_service_visibility(text,boolean,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_cc_service_visibility(text,boolean,uuid) TO service_role;