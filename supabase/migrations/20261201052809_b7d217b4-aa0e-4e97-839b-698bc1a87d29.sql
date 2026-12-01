CREATE OR REPLACE FUNCTION public.staff_lucky_draw_coupon_status(_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
 IF NOT public.is_active_staff(auth.uid(), ARRAY['super_admin']) THEN RAISE EXCEPTION 'Super admin only' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'winner_id',a.winner_id,'person_key',a.person_key,'coupon_id',a.coupon_id,'coupon_status',CASE WHEN a.used_once_at IS NOT NULL THEN 'Used' WHEN a.cancelled_at IS NOT NULL THEN 'Cancelled' WHEN a.expires_at<=now() THEN 'Expired' ELSE 'Issued' END,'notification_status',CASE WHEN a.notification_sent_at IS NOT NULL THEN 'Sent' ELSE 'Pending' END,'expires_at',a.expires_at) ORDER BY a.created_at DESC),'[]'::jsonb) FROM public.lucky_draw_coupon_awards a WHERE campaign_id=_campaign_id);
END $function$;