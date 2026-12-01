DO $fix$
DECLARE d text;
BEGIN
 d:=pg_get_functiondef('public.lucky_draw_issue_coupons(uuid,timestamptz)'::regprocedure);
 d:=replace(d,'DECLARE w record;','DECLARE rw record;');
 d:=replace(d,'FOR w IN SELECT w.*,u.phone','FOR rw IN SELECT w.*,u.phone');
 d:=replace(d,'ph:=coalesce(w.phone,w.offline_phone); k:=public.lucky_draw_winner_key(w.user_id,w.offline_phone);','ph:=coalesce(rw.phone,rw.offline_phone); k:=public.lucky_draw_winner_key(rw.user_id,rw.offline_phone);');
 d:=replace(d,'prize_id=w.prize_id AND person_key=k','prize_id=rw.prize_id AND person_key=k');
 d:=replace(d,'SET winner_id=w.id,updated_at=now() WHERE id=a.id;','SET winner_id=rw.id,updated_at=now() WHERE id=a.id;
   IF a.cancelled_at IS NOT NULL AND a.used_once_at IS NULL AND a.expires_at>now() THEN
    UPDATE public.coupons SET is_active=true,updated_at=now() WHERE id=a.coupon_id;
    UPDATE public.lucky_draw_coupon_awards SET cancelled_at=NULL,updated_at=now() WHERE id=a.id;
    PERFORM public.lucky_draw_audit(''winner_coupon_restored'',_campaign_id,NULL,jsonb_build_object(''award_id'',a.id,''winner_id'',rw.id));
    PERFORM public.lucky_draw_coupon_notify(a.id);
   END IF;');
 d:=replace(d,'VALUES(aid,_campaign_id,w.prize_id,w.id,k,w.user_id,ph,cid,_published_at,expiry)','VALUES(aid,_campaign_id,rw.prize_id,rw.id,k,rw.user_id,ph,cid,_published_at,expiry)');
 d:=replace(d,'IF w.user_id IS NOT NULL THEN','IF rw.user_id IS NOT NULL THEN');
 d:=replace(d,'VALUES(w.user_id,cid,','VALUES(rw.user_id,cid,');
 d:=replace(d,'''winner_id'',w.id,','''winner_id'',rw.id,');
 IF position('DECLARE rw record;' in d)=0 OR position('FOR rw IN SELECT' in d)=0 THEN RAISE EXCEPTION 'Winner variable patch mismatch'; END IF;
 EXECUTE d;
END $fix$;