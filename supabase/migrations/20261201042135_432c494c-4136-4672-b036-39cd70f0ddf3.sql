ALTER POLICY reward_read ON public.lucky_draw_coupon_awards USING (user_id=(SELECT auth.uid()) OR (SELECT public.is_super_admin_user()));
ALTER FUNCTION public.app_lucky_draw_coupons() SECURITY INVOKER;
CREATE OR REPLACE FUNCTION public.staff_lucky_draw_coupon_status(_campaign_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,extensions AS $$
BEGIN
 IF NOT public.is_active_staff(auth.uid()) THEN RAISE EXCEPTION 'Active staff only' USING ERRCODE='42501'; END IF;
 PERFORM public.staff_require_super_admin();
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'winner_id',a.winner_id,'person_key',a.person_key,'coupon_id',a.coupon_id,'coupon_status',CASE WHEN a.used_once_at IS NOT NULL THEN 'Used' WHEN a.cancelled_at IS NOT NULL THEN 'Cancelled' WHEN a.expires_at<=now() THEN 'Expired' ELSE 'Issued' END,'notification_status',CASE WHEN a.notification_sent_at IS NOT NULL THEN 'Sent' ELSE 'Pending' END,'expires_at',a.expires_at) ORDER BY a.created_at DESC),'[]'::jsonb) FROM public.lucky_draw_coupon_awards a WHERE campaign_id=_campaign_id);
END $$;
GRANT EXECUTE ON FUNCTION public.lucky_draw_coupon_sync(uuid) TO service_role;
COMMENT ON FUNCTION public.lucky_draw_coupon_sync(uuid) IS 'Private server-only confirmation of existing push requests. Never sends notifications or accepts caller-supplied delivery status.';
DO $patch$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public.lucky_draw_issue_coupons(uuid,timestamptz)'::regprocedure);
 d:=replace(d,'AND used_once_at IS NULL FOR UPDATE LOOP','AND used_once_at IS NULL LOOP');
 EXECUTE d;
 d:=pg_get_functiondef('public.coupon_convert_phone_grants(uuid,text)'::regprocedure);
 d:=replace(d,'INSERT INTO public.customer_coupons (user_id, coupon_id, source, source_ref)','INSERT INTO public.customer_coupons (user_id, coupon_id, source, source_ref, expires_at)');
 d:=replace(d,'''phone_grant'', g.id::text)', 'CASE WHEN EXISTS(SELECT 1 FROM public.lucky_draw_coupon_awards WHERE coupon_id=g.coupon_id) THEN ''lucky_draw_win'' ELSE ''phone_grant'' END, g.id::text, (SELECT expires_at FROM public.lucky_draw_coupon_awards WHERE coupon_id=g.coupon_id))');
 IF position('lucky_draw_win' in d)=0 THEN RAISE EXCEPTION 'Phone conversion patch mismatch'; END IF; EXECUTE d;
END $patch$;
-- Normal grants keep their permissions; reward grant writes are server-only.
CREATE POLICY lucky_award_no_client_insert ON public.customer_coupons AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(source<>'lucky_draw_win');
CREATE POLICY lucky_award_no_client_update ON public.customer_coupons AS RESTRICTIVE FOR UPDATE TO authenticated USING(source<>'lucky_draw_win') WITH CHECK(source<>'lucky_draw_win');
CREATE POLICY lucky_award_no_client_delete ON public.customer_coupons AS RESTRICTIVE FOR DELETE TO authenticated USING(source<>'lucky_draw_win');

CREATE FUNCTION public.lucky_draw_booking_coupon_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE a public.lucky_draw_coupon_awards; c public.coupons; q jsonb;
BEGIN
 IF NEW.coupon_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.lucky_draw_coupon_awards WHERE coupon_id=NEW.coupon_id) THEN RETURN NEW; END IF;
 SELECT * INTO c FROM public.coupons WHERE id=NEW.coupon_id FOR UPDATE;
 SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE coupon_id=NEW.coupon_id;
 IF a.user_id IS DISTINCT FROM NEW.user_id OR a.cancelled_at IS NOT NULL OR a.used_once_at IS NOT NULL OR a.expires_at<=now() OR NOT c.is_active THEN RAISE EXCEPTION 'Prize coupon is no longer available'; END IF;
 q:=public.coupon_quote_core(NEW.user_id,c.code,NEW.price,coalesce(NEW.service_duration_minutes,round(NEW.duration_hours*60)::int),NEW.service_category_id);
 IF coalesce((q->>'ok')::boolean,false) IS NOT TRUE OR (q->>'discount')::numeric IS DISTINCT FROM NEW.discount_amount THEN RAISE EXCEPTION 'Prize coupon does not match this booking'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.lucky_draw_booking_coupon_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zzz_lucky_draw_coupon_guard BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.lucky_draw_booking_coupon_guard();
