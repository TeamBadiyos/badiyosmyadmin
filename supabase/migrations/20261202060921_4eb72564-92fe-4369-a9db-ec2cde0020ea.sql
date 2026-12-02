CREATE OR REPLACE FUNCTION public.staff_lucky_draw_history(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
 PERFORM require_staff(); PERFORM staff_require_super_admin();
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'action',a.action,'at',a.created_at,
 'by',coalesce(s.name,s.email,a.actor_id::text),'before',a.before_state,'after',a.after_state) ORDER BY a.created_at DESC),'[]'::jsonb)
 FROM (SELECT * FROM public.audit_logs WHERE target_table='lucky_draw_campaigns' AND target_id=_campaign_id ORDER BY created_at DESC LIMIT 500) a
 LEFT JOIN public.staff_users s ON s.auth_user_id=a.actor_id);
END $$;