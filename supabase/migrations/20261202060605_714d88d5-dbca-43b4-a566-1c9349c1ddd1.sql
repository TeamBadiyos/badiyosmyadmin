REVOKE EXECUTE ON FUNCTION public.staff_lucky_draw_offline_entries(uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.staff_lucky_draw_edit_offline_entry(uuid,uuid,text,text) FROM authenticated, service_role;
CREATE OR REPLACE FUNCTION public.staff_lucky_draw_edit_offline_entry(_campaign_id uuid, _entry_id uuid, _full_name text, _phone text, _staff_uid uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE old_row public.lucky_draw_offline_entries; new_phone text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.is_active_staff(_staff_uid) OR NOT EXISTS (SELECT 1 FROM public.staff_users WHERE auth_user_id=_staff_uid AND role='super_admin' AND status='active') THEN RAISE EXCEPTION 'Active Super Admin only' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(_full_name),'') IS NULL THEN RAISE EXCEPTION 'Full name is required'; END IF;
 new_phone := public.phone_std(nullif(btrim(_phone),''));
 IF new_phone IS NOT NULL AND new_phone !~ '^\+91[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Enter a valid +91 mobile number'; END IF;
 SELECT * INTO old_row FROM public.lucky_draw_offline_entries WHERE id=_entry_id AND campaign_id=_campaign_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Entry not found in this campaign'; END IF;
 UPDATE public.lucky_draw_offline_entries SET full_name=btrim(_full_name),phone=new_phone,status='filled',updated_at=now() WHERE id=old_row.id;
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,before_state,after_state)
 VALUES (_staff_uid,'offline_entry_edited','lucky_draw_campaigns',_campaign_id,jsonb_build_object('entry_id',old_row.id,'ticket_no',old_row.ticket_no,'full_name',old_row.full_name,'phone',old_row.phone,'status',old_row.status),jsonb_build_object('entry_id',old_row.id,'ticket_no',old_row.ticket_no,'full_name',btrim(_full_name),'phone',new_phone,'status','filled'));
END $$;
REVOKE ALL ON FUNCTION public.staff_lucky_draw_edit_offline_entry(uuid,uuid,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_lucky_draw_edit_offline_entry(uuid,uuid,text,text,uuid) TO service_role;