CREATE OR REPLACE FUNCTION public.app_visibility_settings() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT jsonb_build_object('show_contest_in_rewards',coalesce((SELECT show_contest_in_rewards FROM app_config WHERE id=1),false),
 'services',coalesce((SELECT jsonb_agg(jsonb_build_object('service_key',k.key,'city',c.name,'status',coalesce(f.status,'hidden'),'visible',coalesce(f.status<>'hidden',false)) ORDER BY c.name,k.ord) FROM cities c CROSS JOIN (VALUES ('clean',1),('wash',2),('solar',3),('store',4),('food',5),('courier',6)) k(key,ord) LEFT JOIN service_flags f ON f.city=c.name AND f.service_key=k.key),'[]'::jsonb),
 'segments',coalesce((SELECT jsonb_agg(jsonb_build_object('slug',k.slug,'status',CASE WHEN coalesce(s.is_active,false) THEN s.visibility_status ELSE 'hidden' END,'visible',coalesce(s.is_active AND s.visibility_status<>'hidden',false)) ORDER BY k.slug) FROM (VALUES ('clean'),('store'),('courier')) k(slug) LEFT JOIN segments s ON s.slug=k.slug),'[]'::jsonb)); $$;
DO $$ DECLARE d text; BEGIN
SELECT pg_get_functiondef('public.staff_set_global_visibility(text,text,boolean)'::regprocedure) INTO d;
d := replace(d,'_show_contest boolean DEFAULT NULL::boolean)','_show_contest boolean DEFAULT NULL::boolean, _staff_uid uuid DEFAULT NULL::uuid)');
d := replace(d,'IF NOT public.is_active_staff(auth.uid(),ARRAY[''super_admin''])','IF auth.role() IS DISTINCT FROM ''service_role'' OR NOT public.is_active_staff(_staff_uid,ARRAY[''super_admin''])');
d := replace(d,'auth.uid()','_staff_uid');
EXECUTE d;
END $$;
REVOKE ALL ON FUNCTION public.staff_set_global_visibility(text,text,boolean) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.staff_set_global_visibility(text,text,boolean,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_set_global_visibility(text,text,boolean,uuid) TO service_role;