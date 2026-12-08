DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.staff_set_global_visibility(text,text,boolean,uuid)'::regprocedure) INTO d;
 d := replace(d,'NOT public.is_active_staff(_staff_uid,ARRAY[''super_admin''])','NOT EXISTS (SELECT 1 FROM public.staff_users WHERE auth_user_id=_staff_uid AND status=''active'' AND role=''super_admin'')');
 EXECUTE d;
END $$;