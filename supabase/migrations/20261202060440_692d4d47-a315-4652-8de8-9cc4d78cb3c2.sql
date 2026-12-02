CREATE OR REPLACE FUNCTION public.staff_lucky_draw_offline_entries(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
 IF NOT public.is_active_staff(auth.uid(), ARRAY['super_admin']::text[]) THEN RAISE EXCEPTION 'Active Super Admin only' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('offline_entry_id',o.id,'entry_no',o.ticket_no,'full_name',o.full_name,'phone',nullif(o.phone,''),'referrals',0,'entries',1,'rank',0,'enrolled_at',o.created_at,'tickets',jsonb_build_array(o.ticket_no)) ORDER BY o.created_at,o.ticket_no),'[]'::jsonb) FROM public.lucky_draw_offline_entries o WHERE o.campaign_id=_campaign_id);
END $$;
REVOKE ALL ON FUNCTION public.staff_lucky_draw_offline_entries(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_lucky_draw_offline_entries(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.staff_lucky_draw_edit_offline_entry(_campaign_id uuid, _entry_id uuid, _full_name text, _phone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE old_row public.lucky_draw_offline_entries; new_phone text;
BEGIN
 IF NOT public.is_active_staff(auth.uid(), ARRAY['super_admin']::text[]) THEN RAISE EXCEPTION 'Active Super Admin only' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(_full_name),'') IS NULL THEN RAISE EXCEPTION 'Full name is required'; END IF;
 new_phone := public.phone_std(nullif(btrim(_phone),''));
 IF new_phone IS NOT NULL AND new_phone !~ '^\+91[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Enter a valid +91 mobile number'; END IF;
 SELECT * INTO old_row FROM public.lucky_draw_offline_entries WHERE id=_entry_id AND campaign_id=_campaign_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Entry not found in this campaign'; END IF;
 UPDATE public.lucky_draw_offline_entries SET full_name=btrim(_full_name),phone=new_phone,status='filled',updated_at=now() WHERE id=old_row.id;
 PERFORM public.lucky_draw_audit('offline_entry_edited',_campaign_id,jsonb_build_object('entry_id',old_row.id,'ticket_no',old_row.ticket_no,'full_name',old_row.full_name,'phone',old_row.phone,'status',old_row.status),jsonb_build_object('entry_id',old_row.id,'ticket_no',old_row.ticket_no,'full_name',btrim(_full_name),'phone',new_phone,'status','filled'));
END $$;
REVOKE ALL ON FUNCTION public.staff_lucky_draw_edit_offline_entry(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_lucky_draw_edit_offline_entry(uuid,uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.staff_lucky_draw_overview(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _r jsonb; _offline jsonb;
BEGIN
 PERFORM require_staff(); PERFORM staff_require_super_admin();
 _offline := public.staff_lucky_draw_offline_entries(_campaign_id);
 SELECT jsonb_build_object(
 'enrolled',(SELECT count(*) FROM lucky_draw_enrolments WHERE campaign_id=_campaign_id) + jsonb_array_length(_offline),
 'total_entries',(SELECT count(*) FROM lucky_draw_tickets WHERE campaign_id=_campaign_id) + jsonb_array_length(_offline),
 'enrolments',coalesce(jsonb_agg(jsonb_build_object('user_id',s.user_id,'entry_no',s.entry_no,'full_name',s.full_name,'phone',s.phone,
 'referrals',s.referrals,'real_referrals',l.real_referrals,'adjustment',l.adjustment,'lb_referrals',l.referrals,'lb_rank',l.rank,'rank',s.rank,'enrolled_at',s.enrolled_at,
 'tickets',(SELECT coalesce(jsonb_agg(t.ticket_no ORDER BY t.ticket_no),'[]'::jsonb) FROM lucky_draw_tickets t WHERE t.campaign_id=_campaign_id AND t.user_id=s.user_id),
 'entries',(SELECT count(*) FROM lucky_draw_tickets t WHERE t.campaign_id=_campaign_id AND t.user_id=s.user_id)) ORDER BY l.rank),'[]'::jsonb))
 INTO _r FROM lucky_draw_standings(_campaign_id) s JOIN lucky_draw_lb_standings(_campaign_id) l ON l.user_id=s.user_id;
 RETURN _r || jsonb_build_object('offline_entries',_offline,'winners',lucky_draw_winners_json(_campaign_id,false));
END $$;