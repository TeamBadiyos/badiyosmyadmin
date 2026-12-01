CREATE TABLE public.lucky_draw_coupon_awards (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid NOT NULL REFERENCES public.lucky_draw_campaigns(id),
 prize_id uuid NOT NULL, winner_id uuid NOT NULL, person_key text NOT NULL, user_id uuid, recipient_phone text,
 coupon_id uuid NOT NULL UNIQUE REFERENCES public.coupons(id), published_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL, cancelled_at timestamptz, used_once_at timestamptz,
 notification_requested_at timestamptz, notification_request_id bigint, notification_sent_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(campaign_id,prize_id,person_key)
);
GRANT SELECT ON public.lucky_draw_coupon_awards TO authenticated, cc_reader;
GRANT ALL ON public.lucky_draw_coupon_awards TO service_role;
ALTER TABLE public.lucky_draw_coupon_awards ENABLE ROW LEVEL SECURITY;
CREATE POLICY reward_read ON public.lucky_draw_coupon_awards FOR SELECT TO authenticated USING (user_id=auth.uid() OR public.is_super_admin_user());
CREATE POLICY cc_reader_all ON public.lucky_draw_coupon_awards FOR SELECT TO cc_reader USING (true);
CREATE TRIGGER a00_phone_std BEFORE INSERT OR UPDATE ON public.lucky_draw_coupon_awards FOR EACH ROW EXECUTE FUNCTION public.trg_phone_std('recipient_phone');
CREATE INDEX ON public.lucky_draw_coupon_awards(user_id) WHERE notification_sent_at IS NULL;

CREATE FUNCTION public.lucky_draw_assert_unique_winner(_campaign_id uuid,_user uuid,_phone text,_except uuid,_type text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE k text:=public.lucky_draw_winner_key(_user,_phone);
BEGIN
 IF _type NOT IN ('lucky_draw','leaderboard') THEN RAISE EXCEPTION 'Invalid prize list'; END IF;
 IF EXISTS(SELECT 1 FROM public.lucky_draw_winners w WHERE w.campaign_id=_campaign_id AND w.prize_type=_type AND w.id IS DISTINCT FROM _except AND (w.user_id=_user OR public.lucky_draw_winner_key(w.user_id,w.offline_phone)=k)) THEN
 RAISE EXCEPTION 'This person already has a prize in this list (one prize per person within each list)'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.lucky_draw_assert_unique_winner(uuid,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.lucky_draw_assert_unique_winner(_campaign_id uuid,_user uuid,_phone text,_except uuid)
RETURNS void LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT public.lucky_draw_assert_unique_winner(_campaign_id,_user,_phone,_except,coalesce((SELECT prize_type FROM public.lucky_draw_winners WHERE id=_except),'lucky_draw')) $$;
DO $patch$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public.staff_lucky_draw_set_winner(uuid,uuid,uuid,uuid,text,text)'::regprocedure);
 d:=replace(d,'PERFORM require_staff(); PERFORM staff_require_super_admin();','PERFORM require_staff(); PERFORM staff_require_super_admin(); PERFORM 1 FROM lucky_draw_campaigns WHERE id=_campaign_id FOR UPDATE;');
 d:=replace(d,'PERFORM lucky_draw_assert_unique_winner(_campaign_id, _uid, CASE WHEN _uid IS NULL THEN _ph END, _id);','PERFORM lucky_draw_assert_unique_winner(_campaign_id, _uid, CASE WHEN _uid IS NULL THEN _ph END, _id, p.prize_type);');
 IF position('_id, p.prize_type)' in d)=0 THEN RAISE EXCEPTION 'Winner caller patch mismatch'; END IF; EXECUTE d;
 d:=pg_get_functiondef('public.staff_lucky_draw_run(uuid)'::regprocedure);
 d:=replace(d,'INTO _won FROM lucky_draw_winners WHERE campaign_id=_campaign_id;','INTO _won FROM lucky_draw_winners WHERE campaign_id=_campaign_id AND prize_type=''lucky_draw'';'); EXECUTE d;
 d:=pg_get_functiondef('public.staff_lucky_draw_generate_leaderboard(uuid)'::regprocedure);
 d:=replace(d,'INTO _won FROM lucky_draw_winners WHERE campaign_id=_campaign_id;','INTO _won FROM lucky_draw_winners WHERE campaign_id=_campaign_id AND prize_type=''leaderboard'';');
 d:=replace(d,'FROM _lb WHERE NOT (user_id = ANY(_won)) ORDER BY rank LIMIT 1;','FROM _lb s WHERE s.rank=i AND NOT (s.user_id = ANY(_won)) AND NOT EXISTS (SELECT 1 FROM lucky_draw_winners w WHERE w.campaign_id=_campaign_id AND w.prize_type=''leaderboard'' AND lucky_draw_winner_key(w.user_id,w.offline_phone)=lucky_draw_winner_key(s.user_id,NULL)) LIMIT 1;');
 IF position('s.rank=i' in d)=0 THEN RAISE EXCEPTION 'Leaderboard rank patch mismatch'; END IF; EXECUTE d;
END $patch$;

-- Internal-only event-driven sender uses the existing protected push endpoint.
CREATE FUNCTION public.lucky_draw_coupon_notify(_award_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE a public.lucky_draw_coupon_awards; url text; secret text; req bigint;
BEGIN
 SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE id=_award_id FOR UPDATE;
 IF a.id IS NULL OR a.user_id IS NULL OR a.cancelled_at IS NOT NULL OR a.expires_at<=now() OR a.notification_request_id IS NOT NULL OR a.notification_sent_at IS NOT NULL THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.device_tokens WHERE user_type='customer' AND user_id=a.user_id) THEN RETURN; END IF;
 SELECT value INTO secret FROM public.edge_runtime_config WHERE key='push_trigger_secret';
 SELECT value INTO url FROM public.edge_runtime_config WHERE key='push_endpoint_url';
 IF secret IS NULL OR secret='' THEN RETURN; END IF;
 url:=coalesce(nullif(url,''),'https://user.badiyos.com/api/public/push/send');
 req:=net.http_post(url:=url,headers:=jsonb_build_object('content-type','application/json','x-internal-secret',secret),body:=jsonb_build_object(
 'user_type','customer','user_id',a.user_id,'alert_type','general','title','🎉 Badhai ho! Aap jeet gaye',
 'body','badiyos Lucky Draw me aapne Free 1 Hour Booking jeeta hai. Coupon aapke account me hai — 30 din me use karein.',
 'data',jsonb_build_object('route','coupons','coupon_code',(SELECT code FROM public.coupons WHERE id=a.coupon_id),'award_id',a.id)));
 UPDATE public.lucky_draw_coupon_awards SET notification_request_id=req,notification_requested_at=now(),updated_at=now() WHERE id=a.id;
 PERFORM public.lucky_draw_audit('winner_coupon_notification_pending',a.campaign_id,NULL,jsonb_build_object('award_id',a.id,'winner_id',a.winner_id));
END $$;
REVOKE ALL ON FUNCTION public.lucky_draw_coupon_notify(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.lucky_draw_coupon_sync(_campaign_id uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE a record; r record; delivered boolean;
BEGIN
 FOR a IN SELECT * FROM public.lucky_draw_coupon_awards WHERE notification_request_id IS NOT NULL AND notification_sent_at IS NULL AND (_campaign_id IS NULL OR campaign_id=_campaign_id) FOR UPDATE LOOP
  SELECT status_code,content,error_msg,timed_out INTO r FROM net._http_response WHERE id=a.notification_request_id;
  IF FOUND THEN
   BEGIN delivered:=r.status_code BETWEEN 200 AND 299 AND coalesce((r.content::jsonb->>'sent')::int,0)>0; EXCEPTION WHEN others THEN delivered:=false; END;
   IF delivered THEN
    UPDATE public.lucky_draw_coupon_awards SET notification_sent_at=now(),updated_at=now() WHERE id=a.id;
    PERFORM public.lucky_draw_audit('winner_coupon_notification_sent',a.campaign_id,NULL,jsonb_build_object('award_id',a.id,'winner_id',a.winner_id));
   END IF;
  END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.lucky_draw_coupon_sync(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.lucky_draw_coupon_claim_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE a record;
BEGIN
 IF TG_TABLE_NAME='customer_coupons' THEN
  UPDATE public.lucky_draw_coupon_awards SET user_id=NEW.user_id,used_once_at=CASE WHEN NEW.status='used' THEN coalesce(used_once_at,NEW.used_at,now()) ELSE used_once_at END,updated_at=now() WHERE coupon_id=NEW.coupon_id;
  FOR a IN SELECT id,campaign_id FROM public.lucky_draw_coupon_awards WHERE coupon_id=NEW.coupon_id LOOP
   PERFORM public.lucky_draw_coupon_notify(a.id);
   IF TG_OP='INSERT' THEN PERFORM public.lucky_draw_audit('winner_coupon_claimed',a.campaign_id,NULL,jsonb_build_object('award_id',a.id)); END IF;
   IF NEW.status='used' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN PERFORM public.lucky_draw_audit('winner_coupon_used',a.campaign_id,NULL,jsonb_build_object('award_id',a.id)); END IF;
  END LOOP;
 ELSIF NEW.user_type='customer' THEN
  PERFORM public.lucky_draw_coupon_sync(NULL);
  FOR a IN SELECT id FROM public.lucky_draw_coupon_awards WHERE user_id=NEW.user_id AND cancelled_at IS NULL AND notification_request_id IS NULL LOOP PERFORM public.lucky_draw_coupon_notify(a.id); END LOOP;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.lucky_draw_coupon_claim_event() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER zz_lucky_coupon_claim AFTER INSERT OR UPDATE OF status ON public.customer_coupons FOR EACH ROW EXECUTE FUNCTION public.lucky_draw_coupon_claim_event();
CREATE TRIGGER zz_lucky_coupon_device AFTER INSERT OR UPDATE OF fcm_token,last_used_at ON public.device_tokens FOR EACH ROW EXECUTE FUNCTION public.lucky_draw_coupon_claim_event();

-- Reconcile the final list under the same campaign lock as the frozen snapshot.
CREATE FUNCTION public.lucky_draw_issue_coupons(_campaign_id uuid,_published_at timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE w record; a public.lucky_draw_coupon_awards; cid uuid; aid uuid; k text; ph text; cat uuid; expiry timestamptz:=_published_at+interval '30 days';
BEGIN
 SELECT id INTO cat FROM public.service_categories WHERE slug='home-cleaning';
 IF cat IS NULL THEN RAISE EXCEPTION 'Clean Home category missing'; END IF;
 FOR a IN SELECT * FROM public.lucky_draw_coupon_awards WHERE campaign_id=_campaign_id AND cancelled_at IS NULL AND used_once_at IS NULL FOR UPDATE LOOP
  IF NOT EXISTS(SELECT 1 FROM public.lucky_draw_winners w JOIN public.lucky_draw_prizes p ON p.id=w.prize_id WHERE w.campaign_id=_campaign_id AND p.id=a.prize_id AND regexp_replace(lower(trim(p.name)),'[[:space:]*]+',' ','g') ~ '^free 1 hour booking ?$' AND public.lucky_draw_winner_key(w.user_id,w.offline_phone)=a.person_key) THEN
   -- Lock the coupon first: concurrent reservation/booking must finish before cancellation.
   PERFORM 1 FROM public.coupons WHERE id=a.coupon_id FOR UPDATE;
   IF EXISTS(SELECT 1 FROM public.customer_coupons WHERE coupon_id=a.coupon_id AND status='used') OR EXISTS(SELECT 1 FROM public.coupon_redemptions WHERE coupon_id=a.coupon_id AND status='applied') THEN CONTINUE; END IF;
   UPDATE public.coupons SET is_active=false,updated_at=now() WHERE id=a.coupon_id;
   UPDATE public.lucky_draw_coupon_awards SET cancelled_at=now(),updated_at=now() WHERE id=a.id;
   PERFORM public.lucky_draw_audit('winner_coupon_cancelled',_campaign_id,NULL,jsonb_build_object('award_id',a.id,'winner_id',a.winner_id));
  END IF;
 END LOOP;
 FOR w IN SELECT w.*,u.phone FROM public.lucky_draw_winners w JOIN public.lucky_draw_prizes p ON p.id=w.prize_id LEFT JOIN public.users u ON u.id=w.user_id WHERE w.campaign_id=_campaign_id AND regexp_replace(lower(trim(p.name)),'[[:space:]*]+',' ','g') ~ '^free 1 hour booking ?$' LOOP
  ph:=coalesce(w.phone,w.offline_phone); k:=public.lucky_draw_winner_key(w.user_id,w.offline_phone);
  SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE campaign_id=_campaign_id AND prize_id=w.prize_id AND person_key=k;
  IF a.id IS NOT NULL THEN
   UPDATE public.lucky_draw_coupon_awards SET winner_id=w.id,updated_at=now() WHERE id=a.id;
   CONTINUE;
  END IF;
  cid:=gen_random_uuid(); aid:=gen_random_uuid();
  INSERT INTO public.coupons(id,code,title,description,discount_type,discount_value,min_order_amount,valid_from,valid_until,total_usage_limit,per_user_limit,audience,is_active,show_in_list,applicable_category_ids,created_by)
   VALUES(cid,'BDYHOUR'||replace(aid::text,'-',''),'Free 1 hour Booking','Clean Home only · Minimum 2 hours · One hour of the booked rate free, before GST · Travel fee excluded','free_minutes',60,0,_published_at,expiry,1,1,'targeted',true,true,ARRAY[cat],auth.uid());
  INSERT INTO public.lucky_draw_coupon_awards(id,campaign_id,prize_id,winner_id,person_key,user_id,recipient_phone,coupon_id,published_at,expires_at)
   VALUES(aid,_campaign_id,w.prize_id,w.id,k,w.user_id,ph,cid,_published_at,expiry);
  IF w.user_id IS NOT NULL THEN
   INSERT INTO public.customer_coupons(user_id,coupon_id,source,source_ref,status,expires_at) VALUES(w.user_id,cid,'lucky_draw_win',aid::text,'available',expiry);
  ELSE
   INSERT INTO public.coupon_phone_grants(coupon_id,phone10,created_by) VALUES(cid,right(regexp_replace(ph,'\D','','g'),10),auth.uid());
  END IF;
  PERFORM public.lucky_draw_audit('winner_coupon_issued',_campaign_id,NULL,jsonb_build_object('award_id',aid,'winner_id',w.id,'coupon_id',cid,'expires_at',expiry));
  PERFORM public.lucky_draw_coupon_notify(aid);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.lucky_draw_issue_coupons(uuid,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_publish(_campaign_id uuid,_published boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE c public.lucky_draw_campaigns; snap jsonb; at_time timestamptz;
BEGIN
 IF NOT public.is_active_staff(auth.uid()) THEN RAISE EXCEPTION 'Active staff only' USING ERRCODE='42501'; END IF;
 PERFORM public.staff_require_super_admin();
 SELECT * INTO c FROM public.lucky_draw_campaigns WHERE id=_campaign_id FOR UPDATE;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign not found'; END IF;
 IF NOT _published THEN RAISE EXCEPTION 'Publishing is one-time; use Publish latest edits'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.lucky_draw_winners WHERE campaign_id=_campaign_id) THEN RAISE EXCEPTION 'No winners to publish'; END IF;
 at_time:=coalesce(c.winners_published_at,now());
 PERFORM public.lucky_draw_issue_coupons(_campaign_id,at_time);
 snap:=public.lucky_draw_winners_json(_campaign_id,true);
 UPDATE public.lucky_draw_campaigns SET winners_published=true,published_winners=snap,winners_published_at=at_time,updated_at=now() WHERE id=_campaign_id;
 PERFORM public.lucky_draw_audit(CASE WHEN c.winners_published_at IS NULL THEN 'winners_published' ELSE 'winners_edits_published' END,_campaign_id,c.published_winners,jsonb_build_object('published',true,'winners',snap));
END $$;

-- Only award coupons receive the minimum-duration and lifetime single-use checks.
DO $patch$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public.coupon_quote_core(uuid,text,numeric,integer,uuid)'::regprocedure);
 d:=replace(d,'IF c.id IS NULL THEN RETURN jsonb_build_object(''ok'',false,''reason'',''invalid_code''); END IF;',
 'IF c.id IS NULL THEN RETURN jsonb_build_object(''ok'',false,''reason'',''invalid_code''); END IF;
  IF EXISTS(SELECT 1 FROM public.lucky_draw_coupon_awards a WHERE a.coupon_id=c.id) THEN
   IF EXISTS(SELECT 1 FROM public.lucky_draw_coupon_awards a WHERE a.coupon_id=c.id AND a.used_once_at IS NOT NULL) THEN RETURN jsonb_build_object(''ok'',false,''reason'',''already_used''); END IF;
   IF coalesce(_duration_minutes,0)<120 THEN RETURN jsonb_build_object(''ok'',false,''reason'',''not_applicable'',''min_duration_minutes'',120); END IF;
  END IF;');
 IF position('min_duration_minutes' in d)=0 THEN RAISE EXCEPTION 'Coupon duration patch mismatch'; END IF; EXECUTE d;
 d:=pg_get_functiondef('public.system_coupon_reserve(uuid,text,numeric,integer,text,uuid)'::regprocedure);
 d:=replace(d,'BEGIN', 'BEGIN
  IF EXISTS(SELECT 1 FROM public.lucky_draw_coupon_awards a JOIN public.coupons c ON c.id=a.coupon_id WHERE upper(c.code)=upper(btrim(_code))) THEN
   PERFORM 1 FROM public.coupons c WHERE upper(c.code)=upper(btrim(_code)) FOR UPDATE;
  END IF;'); EXECUTE d;
END $patch$;

-- Read own award history without changing my_coupons or normal checkout lists.
CREATE FUNCTION public.app_lucky_draw_coupons() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('coupon_id',a.coupon_id,'code',c.code,'title',c.title,'expires_at',a.expires_at,'status',CASE WHEN a.used_once_at IS NOT NULL THEN 'Used' WHEN a.cancelled_at IS NOT NULL THEN 'Cancelled' WHEN a.expires_at<=now() THEN 'Expired' ELSE 'Issued' END) ORDER BY a.created_at DESC),'[]'::jsonb)
 FROM public.lucky_draw_coupon_awards a JOIN public.coupons c ON c.id=a.coupon_id WHERE a.user_id=auth.uid() $$;
REVOKE ALL ON FUNCTION public.app_lucky_draw_coupons() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.app_lucky_draw_coupons() TO authenticated;
CREATE FUNCTION public.staff_lucky_draw_coupon_status(_campaign_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 IF NOT public.is_active_staff(auth.uid()) THEN RAISE EXCEPTION 'Active staff only' USING ERRCODE='42501'; END IF;
 PERFORM public.staff_require_super_admin(); PERFORM public.lucky_draw_coupon_sync(_campaign_id);
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'winner_id',a.winner_id,'person_key',a.person_key,'coupon_id',a.coupon_id,'coupon_status',CASE WHEN a.used_once_at IS NOT NULL THEN 'Used' WHEN a.cancelled_at IS NOT NULL THEN 'Cancelled' WHEN a.expires_at<=now() THEN 'Expired' ELSE 'Issued' END,'notification_status',CASE WHEN a.notification_sent_at IS NOT NULL THEN 'Sent' ELSE 'Pending' END,'expires_at',a.expires_at) ORDER BY a.created_at DESC),'[]'::jsonb) FROM public.lucky_draw_coupon_awards a WHERE campaign_id=_campaign_id);
END $$;
REVOKE ALL ON FUNCTION public.staff_lucky_draw_coupon_status(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_lucky_draw_coupon_status(uuid) TO authenticated;
