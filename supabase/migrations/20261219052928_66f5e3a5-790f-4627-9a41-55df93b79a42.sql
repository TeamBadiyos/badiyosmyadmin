DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.staff_set_city_service_status(uuid,text,text,text,timestamptz,timestamptz)'::regprocedure) INTO d;
 d:=replace(d,'_known_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)','_known_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _staff_uid uuid DEFAULT NULL::uuid)');
 d:=replace(d,'auth.uid()','_staff_uid');
 d:=replace(d,'NOT public.is_active_staff(_staff_uid,ARRAY[''super_admin''])','auth.role() IS DISTINCT FROM ''service_role'' OR NOT EXISTS(SELECT 1 FROM public.staff_users WHERE auth_user_id=_staff_uid AND status=''active'' AND role=''super_admin'')');
 d:=replace(d,'city_id=ANY(public.staff_allowed_city_ids())','(NOT EXISTS(SELECT 1 FROM public.staff_city_access sc JOIN public.staff_users s ON s.id=sc.staff_user_id WHERE s.auth_user_id=_staff_uid) OR city_id IN (SELECT sc.city_id FROM public.staff_city_access sc JOIN public.staff_users s ON s.id=sc.staff_user_id WHERE s.auth_user_id=_staff_uid))');
 EXECUTE d;
 SELECT pg_get_functiondef('public.staff_undo_city_service_status(uuid)'::regprocedure) INTO d;
 d:=replace(d,'(_audit_id uuid)','(_audit_id uuid, _staff_uid uuid)'); d:=replace(d,'auth.uid()','_staff_uid');
 d:=replace(d,'NOT public.is_active_staff(_staff_uid,ARRAY[''super_admin''])','auth.role() IS DISTINCT FROM ''service_role'' OR NOT EXISTS(SELECT 1 FROM public.staff_users WHERE auth_user_id=_staff_uid AND status=''active'' AND role=''super_admin'')');
 d:=replace(d,'city_id=ANY(public.staff_allowed_city_ids())','(NOT EXISTS(SELECT 1 FROM public.staff_city_access sc JOIN public.staff_users s ON s.id=sc.staff_user_id WHERE s.auth_user_id=_staff_uid) OR city_id IN (SELECT sc.city_id FROM public.staff_city_access sc JOIN public.staff_users s ON s.id=sc.staff_user_id WHERE s.auth_user_id=_staff_uid))'); EXECUTE d;
END $$;
REVOKE ALL ON FUNCTION public.staff_set_city_service_status(uuid,text,text,text,timestamptz,timestamptz),public.staff_undo_city_service_status(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.staff_set_city_service_status(uuid,text,text,text,timestamptz,timestamptz,uuid),public.staff_undo_city_service_status(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_city_service_status(uuid,text,text,text,timestamptz,timestamptz,uuid),public.staff_undo_city_service_status(uuid,uuid) TO service_role;
ALTER FUNCTION public.staff_lucky_draw_coupon_status(uuid) SECURITY INVOKER;
CREATE POLICY "Ops Managers read Lucky Draw coupon status" ON public.lucky_draw_coupon_awards FOR SELECT TO authenticated USING(public.is_active_staff(auth.uid(),ARRAY['ops_manager']));