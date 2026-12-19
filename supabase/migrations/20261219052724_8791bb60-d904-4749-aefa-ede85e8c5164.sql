CREATE FUNCTION public.staff_set_city_service_status(_flag_id uuid,_status text,_message_en text DEFAULT NULL,_message_mr text DEFAULT NULL,_resume_at timestamptz DEFAULT NULL,_known_updated_at timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.service_flags; a uuid; after_ jsonb;
BEGIN
 IF NOT public.is_active_staff(auth.uid(),ARRAY['super_admin']) THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE='42501'; END IF;
 IF _status IS NULL OR _status NOT IN ('live','coming_soon','temporarily_stopped','hidden') THEN RAISE EXCEPTION 'Invalid status'; END IF;
 SELECT * INTO r FROM public.service_flags WHERE id=_flag_id AND city_id=ANY(public.staff_allowed_city_ids()) FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION 'City service unavailable' USING ERRCODE='42501'; END IF;
 IF _known_updated_at IS NOT NULL AND _known_updated_at IS DISTINCT FROM coalesce(r.status_updated_at,r.updated_at) THEN RAISE EXCEPTION 'Service changed; refresh before saving'; END IF;
 UPDATE public.service_flags SET status=_status,is_active=(_status<>'hidden'),status_message_en=nullif(btrim(_message_en),''),status_message_mr=nullif(btrim(_message_mr),''),resume_at=coalesce(_resume_at,r.resume_at),status_updated_at=clock_timestamp(),status_updated_by=auth.uid() WHERE id=r.id RETURNING jsonb_build_object('status',status,'is_active',is_active,'status_message_en',status_message_en,'status_message_mr',status_message_mr,'resume_at',resume_at,'status_updated_at',status_updated_at) INTO after_;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(auth.uid(),'city_service_status_change','service_flags',r.id,jsonb_build_object('status',r.status,'is_active',r.is_active,'status_message_en',r.status_message_en,'status_message_mr',r.status_message_mr,'resume_at',r.resume_at),after_) RETURNING id INTO a;
 RETURN jsonb_build_object('ok',true,'undoToken',a);
END $$;
REVOKE ALL ON FUNCTION public.staff_set_city_service_status(uuid,text,text,text,timestamptz,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_set_city_service_status(uuid,text,text,text,timestamptz,timestamptz) TO authenticated;
CREATE FUNCTION public.staff_undo_city_service_status(_audit_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.audit_logs; r public.service_flags; cur jsonb;
BEGIN
 IF NOT public.is_active_staff(auth.uid(),ARRAY['super_admin']) THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.audit_logs WHERE id=_audit_id AND action='city_service_status_change' AND actor_id=auth.uid() FOR UPDATE;
 IF a.id IS NULL OR a.created_at<now()-interval '10 minutes' OR EXISTS(SELECT 1 FROM public.audit_logs WHERE action='city_service_status_undo' AND after_state->>'undoToken'=_audit_id::text) THEN RAISE EXCEPTION 'Undo unavailable or expired'; END IF;
 SELECT * INTO r FROM public.service_flags WHERE id=a.target_id AND city_id=ANY(public.staff_allowed_city_ids()) FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION 'City service unavailable' USING ERRCODE='42501'; END IF;
 cur:=jsonb_build_object('status',r.status,'is_active',r.is_active,'status_message_en',r.status_message_en,'status_message_mr',r.status_message_mr,'resume_at',r.resume_at,'status_updated_at',r.status_updated_at);
 IF cur IS DISTINCT FROM a.after_state THEN RAISE EXCEPTION 'Service changed; cannot undo'; END IF;
 UPDATE public.service_flags SET status=a.before_state->>'status',is_active=(a.before_state->>'is_active')::boolean,status_message_en=a.before_state->>'status_message_en',status_message_mr=a.before_state->>'status_message_mr',resume_at=(a.before_state->>'resume_at')::timestamptz,status_updated_at=clock_timestamp(),status_updated_by=auth.uid() WHERE id=r.id;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(auth.uid(),'city_service_status_undo','service_flags',r.id,cur,a.before_state||jsonb_build_object('undoToken',_audit_id));
END $$;
REVOKE ALL ON FUNCTION public.staff_undo_city_service_status(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_undo_city_service_status(uuid) TO authenticated;
DO $$ DECLARE n text; d text; BEGIN
 FOREACH n IN ARRAY ARRAY['staff_lucky_draw_overview','staff_lucky_draw_history'] LOOP
 SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace WHERE ns.nspname='public' AND p.proname=n;
 d:=replace(d,'PERFORM require_staff(); PERFORM staff_require_super_admin();', 'IF NOT public.is_active_staff(auth.uid(), ARRAY[''super_admin'',''ops_manager'']) THEN RAISE EXCEPTION ''Rewards viewer only'' USING ERRCODE=''42501''; END IF;');
 EXECUTE d;
 END LOOP;
 SELECT pg_get_functiondef('public.staff_lucky_draw_offline_entries(uuid)'::regprocedure) INTO d;
 EXECUTE replace(d,'ARRAY[''super_admin'']::text[]','ARRAY[''super_admin'',''ops_manager'']::text[]');
 SELECT pg_get_functiondef('public.staff_lucky_draw_coupon_status(uuid)'::regprocedure) INTO d;
 d:=replace(d,'ARRAY[''super_admin'']','ARRAY[''super_admin'',''ops_manager'']'); EXECUTE d;
 SELECT pg_get_functiondef('public.staff_set_global_visibility(text,text,boolean,uuid)'::regprocedure) INTO d;
 EXECUTE replace(d,',resume_at=NULL','');
END $$;
ALTER FUNCTION public.staff_lucky_draw_coupon_status(uuid) SECURITY DEFINER;