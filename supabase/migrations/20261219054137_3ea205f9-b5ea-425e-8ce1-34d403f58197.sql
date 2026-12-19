CREATE FUNCTION public.staff_rewards_safe_json(_value jsonb,_mask boolean) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$ DECLARE result_ jsonb; BEGIN
 IF NOT _mask OR _value IS NULL THEN RETURN _value; END IF;
 IF jsonb_typeof(_value)='object' THEN SELECT coalesce(jsonb_object_agg(key,CASE WHEN key IN ('phone','offline_phone','person_key','_phone') AND jsonb_typeof(value)='string' THEN to_jsonb(public.mask_phone(value#>>'{}')) ELSE public.staff_rewards_safe_json(value,true) END),'{}'::jsonb) INTO result_ FROM jsonb_each(_value); RETURN result_;
 ELSIF jsonb_typeof(_value)='array' THEN SELECT coalesce(jsonb_agg(public.staff_rewards_safe_json(value,true) ORDER BY ord),'[]'::jsonb) INTO result_ FROM jsonb_array_elements(_value) WITH ORDINALITY a(value,ord); RETURN result_;
 ELSE RETURN _value; END IF;
END $$;
REVOKE ALL ON FUNCTION public.staff_rewards_safe_json(jsonb,boolean) FROM PUBLIC,anon,authenticated;
DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.staff_lucky_draw_overview(uuid)'::regprocedure) INTO d;
 EXECUTE replace(d,'RETURN _r || jsonb_build_object(''offline_entries'',_offline,''winners'',lucky_draw_winners_json(_campaign_id,false));','RETURN public.staff_rewards_safe_json(_r || jsonb_build_object(''offline_entries'',_offline,''winners'',lucky_draw_winners_json(_campaign_id,false)),public.staff_role()<>''super_admin'');');
 SELECT pg_get_functiondef('public.staff_lucky_draw_history(uuid)'::regprocedure) INTO d;
 d:=replace(d,'RETURN (SELECT','RETURN public.staff_rewards_safe_json((SELECT'); d:=replace(d,'s.auth_user_id=a.actor_id);','s.auth_user_id=a.actor_id),public.staff_role()<>''super_admin'');'); EXECUTE d;
END $$;