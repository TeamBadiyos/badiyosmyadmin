
ALTER FUNCTION public.staff_lucky_draw_run(uuid) SET search_path = public, extensions;

ALTER TABLE public.lucky_draw_winners
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'selected',
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS note text,
  ADD COLUMN IF NOT EXISTS offline_name text,
  ADD COLUMN IF NOT EXISTS offline_phone text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.lucky_draw_winners ADD CONSTRAINT ldw_status_chk CHECK (status IN ('selected','notified','delivered'));
ALTER TABLE public.lucky_draw_winners ADD CONSTRAINT ldw_person_chk CHECK (user_id IS NOT NULL OR offline_phone IS NOT NULL);
CREATE TRIGGER a00_phone_std BEFORE INSERT OR UPDATE ON public.lucky_draw_winners FOR EACH ROW EXECUTE FUNCTION trg_phone_std('offline_phone');

ALTER TABLE public.lucky_draw_campaigns
  ADD COLUMN IF NOT EXISTS published_winners jsonb,
  ADD COLUMN IF NOT EXISTS winners_published_at timestamptz,
  ADD COLUMN IF NOT EXISTS leaderboard_generated_at timestamptz;

CREATE TABLE public.lucky_draw_referral_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.lucky_draw_campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  delta integer NOT NULL CHECK (delta <> 0),
  reason text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.lucky_draw_referral_adjustments(campaign_id, user_id);
GRANT SELECT ON public.lucky_draw_referral_adjustments TO authenticated;
GRANT ALL ON public.lucky_draw_referral_adjustments TO service_role;
ALTER TABLE public.lucky_draw_referral_adjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY ldra_read ON public.lucky_draw_referral_adjustments FOR SELECT TO authenticated USING (public.is_super_admin_user());

CREATE OR REPLACE FUNCTION public.lucky_draw_mask_phone(_p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
  SELECT CASE WHEN length(regexp_replace(coalesce(_p,''),'\D','','g')) < 10 THEN NULL ELSE
    left(right(regexp_replace(_p,'\D','','g'),10),2) || 'XXXXXX' || right(regexp_replace(_p,'\D','','g'),2) END $$;

-- Leaderboard standings = real referrals + manual adjustment (leaderboard only)
CREATE OR REPLACE FUNCTION public.lucky_draw_lb_standings(_campaign_id uuid)
RETURNS TABLE(user_id uuid, entry_no text, full_name text, phone text, real_referrals integer, adjustment integer, referrals integer, rank integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  WITH s AS (SELECT * FROM lucky_draw_standings(_campaign_id)),
  a AS (SELECT ra.user_id, sum(ra.delta)::int adj FROM lucky_draw_referral_adjustments ra WHERE ra.campaign_id=_campaign_id GROUP BY ra.user_id)
  SELECT s.user_id, s.entry_no, s.full_name, s.phone, s.referrals, coalesce(a.adj,0),
    greatest(s.referrals + coalesce(a.adj,0),0),
    (row_number() OVER (ORDER BY greatest(s.referrals + coalesce(a.adj,0),0) DESC, s.enrolled_at ASC))::int
  FROM s LEFT JOIN a ON a.user_id=s.user_id $$;
REVOKE ALL ON FUNCTION public.lucky_draw_lb_standings(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.lucky_draw_winner_key(_user uuid, _phone text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT right(regexp_replace(coalesce(_phone,(SELECT phone FROM users WHERE id=_user),_user::text),'\D','','g'),10) $$;
REVOKE ALL ON FUNCTION public.lucky_draw_winner_key(uuid,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.lucky_draw_assert_unique_winner(_campaign_id uuid, _user uuid, _phone text, _except uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE _k text := lucky_draw_winner_key(_user,_phone);
BEGIN
  IF EXISTS (SELECT 1 FROM lucky_draw_winners w WHERE w.campaign_id=_campaign_id AND w.id IS DISTINCT FROM _except
     AND (w.user_id = _user OR lucky_draw_winner_key(w.user_id,w.offline_phone) = _k)) THEN
    RAISE EXCEPTION 'This person already has a prize in this campaign (one prize per person)'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.lucky_draw_assert_unique_winner(uuid,uuid,text,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.lucky_draw_winners_json(_campaign_id uuid, _masked boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'type',w.prize_type,'prize_type',w.prize_type,'prize_id',w.prize_id,'rank',w.rank,
    'prize',p.name,'prize_name',p.name,'prize_value',p.value_inr,'ticket_no',w.ticket_no,
    'name', CASE WHEN _masked THEN lucky_draw_display_name(coalesce(u.full_name,w.offline_name)) ELSE coalesce(u.full_name,w.offline_name) END,
    'full_name', CASE WHEN _masked THEN NULL ELSE coalesce(u.full_name,w.offline_name) END,
    'phone', CASE WHEN _masked THEN lucky_draw_mask_phone(coalesce(u.phone,w.offline_phone)) ELSE coalesce(u.phone,w.offline_phone) END,
    'user_id', CASE WHEN _masked THEN NULL ELSE w.user_id END,
    'offline', w.user_id IS NULL, 'status', w.status, 'photo_url', w.photo_url,
    'note', CASE WHEN _masked THEN NULL ELSE w.note END, 'entries', w.entries, 'referrals', w.referrals,
    'entry_no', w.ticket_no)
    ORDER BY w.prize_type DESC, p.sort_no, w.rank, w.created_at),'[]'::jsonb)
  FROM lucky_draw_winners w LEFT JOIN lucky_draw_prizes p ON p.id=w.prize_id LEFT JOIN users u ON u.id=w.user_id
  WHERE w.campaign_id=_campaign_id $$;
REVOKE ALL ON FUNCTION public.lucky_draw_winners_json(uuid,boolean) FROM PUBLIC, anon, authenticated;

-- Run: Lucky Draw prizes only → DRAFT (leaderboard has its own Generate)
CREATE OR REPLACE FUNCTION public.staff_lucky_draw_run(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE c lucky_draw_campaigns; _seed text := encode(extensions.gen_random_bytes(16),'hex'); _enrolled int; p record; i int; _pick record; _won uuid[]; _lucky int := 0;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  SELECT * INTO c FROM lucky_draw_campaigns WHERE id=_campaign_id FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign not found'; END IF;
  IF c.draw_executed_at IS NOT NULL THEN RAISE EXCEPTION 'Draw already run. Clear draft winners first to run again.'; END IF;
  SELECT count(*) INTO _enrolled FROM lucky_draw_enrolments WHERE campaign_id=_campaign_id;
  IF now() < c.end_at AND (c.enrolment_target <= 0 OR _enrolled < c.enrolment_target) THEN
    RAISE EXCEPTION 'Draw allowed only after end date or once target is reached'; END IF;
  IF _enrolled = 0 THEN RAISE EXCEPTION 'No enrolments'; END IF;
  PERFORM lucky_draw_sync_tickets(_campaign_id);
  SELECT coalesce(array_agg(user_id) FILTER (WHERE user_id IS NOT NULL),'{}') INTO _won FROM lucky_draw_winners WHERE campaign_id=_campaign_id;
  CREATE TEMP TABLE _st ON COMMIT DROP AS SELECT * FROM lucky_draw_standings(_campaign_id, c.end_at);
  PERFORM setseed(((('x'||left(_seed,8))::bit(32)::bigint)::float8 / 4294967295.0) * 2 - 1);
  CREATE TEMP TABLE _keys ON COMMIT DROP AS
    SELECT t.user_id, t.ticket_no, s.entries, s.referrals, random() AS k
    FROM (SELECT * FROM lucky_draw_tickets WHERE campaign_id=_campaign_id AND (c.referral_bonus_enabled OR ticket_type='base') ORDER BY ticket_no) t
    JOIN _st s ON s.user_id=t.user_id;
  FOR p IN SELECT * FROM lucky_draw_prizes WHERE campaign_id=_campaign_id AND prize_type='lucky_draw' ORDER BY sort_no, created_at LOOP
    FOR i IN 1..p.quantity LOOP
      SELECT * INTO _pick FROM _keys WHERE NOT (user_id = ANY(_won)) ORDER BY k LIMIT 1;
      EXIT WHEN _pick.user_id IS NULL;
      INSERT INTO lucky_draw_winners(campaign_id, prize_id, user_id, prize_type, entries, referrals, ticket_no)
      VALUES (_campaign_id, p.id, _pick.user_id, 'lucky_draw', _pick.entries, _pick.referrals, _pick.ticket_no);
      _won := _won || _pick.user_id; _lucky := _lucky + 1; _pick := NULL;
    END LOOP;
  END LOOP;
  UPDATE lucky_draw_campaigns SET draw_executed_at=now(), draw_seed=_seed WHERE id=_campaign_id;
  PERFORM lucky_draw_audit('lucky_draw_run', _campaign_id, NULL, jsonb_build_object('seed',_seed,'enrolled',_enrolled,'winners',lucky_draw_winners_json(_campaign_id,false)));
  RETURN jsonb_build_object('seed',_seed,'lucky_winners',_lucky,'leaderboard_winners',0);
END $$;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_generate_leaderboard(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE c lucky_draw_campaigns; p record; i int; _pick record; _won uuid[]; _n int := 0; _missing int := 0;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  SELECT * INTO c FROM lucky_draw_campaigns WHERE id=_campaign_id FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign not found'; END IF;
  IF c.leaderboard_generated_at IS NOT NULL THEN RAISE EXCEPTION 'Leaderboard winners already generated. Clear them first.'; END IF;
  SELECT coalesce(array_agg(user_id) FILTER (WHERE user_id IS NOT NULL),'{}') INTO _won FROM lucky_draw_winners WHERE campaign_id=_campaign_id;
  CREATE TEMP TABLE _lb ON COMMIT DROP AS SELECT * FROM lucky_draw_lb_standings(_campaign_id);
  FOR p IN SELECT * FROM lucky_draw_prizes WHERE campaign_id=_campaign_id AND prize_type='leaderboard' ORDER BY rank_from LOOP
    FOR i IN p.rank_from..p.rank_to LOOP
      SELECT * INTO _pick FROM _lb WHERE NOT (user_id = ANY(_won)) ORDER BY rank LIMIT 1;
      IF _pick.user_id IS NULL THEN _missing := _missing + 1; CONTINUE; END IF;
      INSERT INTO lucky_draw_winners(campaign_id, prize_id, user_id, prize_type, rank, referrals, ticket_no)
      VALUES (_campaign_id, p.id, _pick.user_id, 'leaderboard', i, _pick.referrals, _pick.entry_no);
      _won := _won || _pick.user_id; _n := _n + 1; _pick := NULL;
    END LOOP;
  END LOOP;
  UPDATE lucky_draw_campaigns SET leaderboard_generated_at=now() WHERE id=_campaign_id;
  PERFORM lucky_draw_audit('leaderboard_winners_generated', _campaign_id, NULL, jsonb_build_object('count',_n,'empty_slots',_missing));
  RETURN jsonb_build_object('winners',_n,'empty_slots',_missing);
END $$;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_clear_draft(_campaign_id uuid, _type text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE c lucky_draw_campaigns; _b jsonb;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  IF _type NOT IN ('lucky_draw','leaderboard') THEN RAISE EXCEPTION 'Invalid type'; END IF;
  SELECT * INTO c FROM lucky_draw_campaigns WHERE id=_campaign_id FOR UPDATE;
  IF c.winners_published OR c.winners_published_at IS NOT NULL THEN RAISE EXCEPTION 'Winners were already published; draft can no longer be cleared'; END IF;
  SELECT jsonb_agg(to_jsonb(w)) INTO _b FROM lucky_draw_winners w WHERE campaign_id=_campaign_id AND prize_type=_type;
  DELETE FROM lucky_draw_winners WHERE campaign_id=_campaign_id AND prize_type=_type;
  IF _type='lucky_draw' THEN UPDATE lucky_draw_campaigns SET draw_executed_at=NULL, draw_seed=NULL WHERE id=_campaign_id;
  ELSE UPDATE lucky_draw_campaigns SET leaderboard_generated_at=NULL WHERE id=_campaign_id; END IF;
  PERFORM lucky_draw_audit('winners_draft_cleared', _campaign_id, jsonb_build_object('type',_type,'winners',_b), NULL);
END $$;

-- Add / change winner (member or offline). _winner_id NULL = add to an empty slot of _prize_id
CREATE OR REPLACE FUNCTION public.staff_lucky_draw_set_winner(_campaign_id uuid, _winner_id uuid, _prize_id uuid, _user_id uuid, _offline_name text, _offline_phone text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE p lucky_draw_prizes; _b jsonb; _id uuid := _winner_id; _uid uuid := _user_id; _ph text; _cnt int; _ticket text; _rank int;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  IF _id IS NOT NULL THEN
    SELECT to_jsonb(w) INTO _b FROM lucky_draw_winners w WHERE id=_id AND campaign_id=_campaign_id FOR UPDATE;
    IF _b IS NULL THEN RAISE EXCEPTION 'Winner not found'; END IF;
    _prize_id := (_b->>'prize_id')::uuid; _rank := (_b->>'rank')::int;
  END IF;
  SELECT * INTO p FROM lucky_draw_prizes WHERE id=_prize_id AND campaign_id=_campaign_id;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Prize not found'; END IF;
  IF _uid IS NULL THEN
    _ph := right(regexp_replace(coalesce(_offline_phone,''),'\D','','g'),10);
    IF length(_ph) <> 10 THEN RAISE EXCEPTION 'Valid 10-digit phone required'; END IF;
    IF coalesce(trim(_offline_name),'') = '' THEN RAISE EXCEPTION 'Name required'; END IF;
    SELECT id INTO _uid FROM users WHERE right(regexp_replace(coalesce(phone,''),'\D','','g'),10)=_ph AND deleted_at IS NULL LIMIT 1;
  END IF;
  PERFORM lucky_draw_assert_unique_winner(_campaign_id, _uid, CASE WHEN _uid IS NULL THEN _ph END, _id);
  IF _uid IS NOT NULL THEN SELECT entry_no INTO _ticket FROM lucky_draw_enrolments WHERE campaign_id=_campaign_id AND user_id=_uid; END IF;
  IF _id IS NULL THEN
    SELECT count(*) INTO _cnt FROM lucky_draw_winners WHERE prize_id=p.id;
    IF _cnt >= p.quantity THEN RAISE EXCEPTION 'All slots of this prize are filled'; END IF;
    IF p.prize_type='leaderboard' THEN
      SELECT min(r) INTO _rank FROM generate_series(p.rank_from,p.rank_to) r WHERE NOT EXISTS (SELECT 1 FROM lucky_draw_winners w WHERE w.prize_id=p.id AND w.rank=r);
    END IF;
    INSERT INTO lucky_draw_winners(campaign_id, prize_id, user_id, prize_type, rank, ticket_no, offline_name, offline_phone)
    VALUES (_campaign_id, p.id, _uid, p.prize_type, _rank, _ticket, CASE WHEN _uid IS NULL THEN trim(_offline_name) END, CASE WHEN _uid IS NULL THEN _ph END)
    RETURNING id INTO _id;
  ELSE
    UPDATE lucky_draw_winners SET user_id=_uid, ticket_no=_ticket, entries=NULL, referrals=NULL,
      offline_name=CASE WHEN _uid IS NULL THEN trim(_offline_name) END, offline_phone=CASE WHEN _uid IS NULL THEN _ph END,
      status='selected', updated_at=now() WHERE id=_id;
  END IF;
  PERFORM lucky_draw_audit(CASE WHEN _b IS NULL THEN 'winner_added' ELSE 'winner_changed' END, _campaign_id, _b,
    (SELECT to_jsonb(w) FROM lucky_draw_winners w WHERE id=_id));
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_update_winner(_winner_id uuid, _status text, _photo_url text, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE _b jsonb;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  IF _status NOT IN ('selected','notified','delivered') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  SELECT to_jsonb(w) INTO _b FROM lucky_draw_winners w WHERE id=_winner_id;
  IF _b IS NULL THEN RAISE EXCEPTION 'Winner not found'; END IF;
  UPDATE lucky_draw_winners SET status=_status, photo_url=nullif(trim(coalesce(_photo_url,'')),''), note=nullif(trim(coalesce(_note,'')),''), updated_at=now() WHERE id=_winner_id;
  PERFORM lucky_draw_audit('winner_updated', (_b->>'campaign_id')::uuid, _b, (SELECT to_jsonb(w) FROM lucky_draw_winners w WHERE id=_winner_id));
END $$;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_remove_winner(_winner_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE _b jsonb;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  SELECT to_jsonb(w) INTO _b FROM lucky_draw_winners w WHERE id=_winner_id;
  IF _b IS NULL THEN RAISE EXCEPTION 'Winner not found'; END IF;
  DELETE FROM lucky_draw_winners WHERE id=_winner_id;
  PERFORM lucky_draw_audit('winner_removed', (_b->>'campaign_id')::uuid, _b, NULL);
END $$;

-- Publish freezes a snapshot; Customer App reads only the snapshot
CREATE OR REPLACE FUNCTION public.staff_lucky_draw_publish(_campaign_id uuid, _published boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE _snap jsonb;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  IF _published THEN
    IF NOT EXISTS (SELECT 1 FROM lucky_draw_winners WHERE campaign_id=_campaign_id) THEN RAISE EXCEPTION 'No winners to publish'; END IF;
    _snap := lucky_draw_winners_json(_campaign_id, true);
    UPDATE lucky_draw_campaigns SET winners_published=true, published_winners=_snap, winners_published_at=now() WHERE id=_campaign_id;
  ELSE
    UPDATE lucky_draw_campaigns SET winners_published=false WHERE id=_campaign_id;
  END IF;
  PERFORM lucky_draw_audit(CASE WHEN _published THEN 'winners_published' ELSE 'winners_unpublished' END, _campaign_id, NULL,
    jsonb_build_object('published',_published,'winners',_snap));
END $$;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_adjust_referrals(_campaign_id uuid, _user_id uuid, _delta int, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE _cur int;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  IF coalesce(_delta,0) = 0 THEN RAISE EXCEPTION 'Adjustment must be non-zero'; END IF;
  IF coalesce(length(trim(_reason)),0) < 3 THEN RAISE EXCEPTION 'Reason is required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM lucky_draw_enrolments WHERE campaign_id=_campaign_id AND user_id=_user_id) THEN RAISE EXCEPTION 'Not enrolled in this campaign'; END IF;
  SELECT referrals INTO _cur FROM lucky_draw_lb_standings(_campaign_id) WHERE user_id=_user_id;
  IF _cur + _delta < 0 THEN RAISE EXCEPTION 'Leaderboard count cannot go below 0'; END IF;
  INSERT INTO lucky_draw_referral_adjustments(campaign_id,user_id,delta,reason,created_by) VALUES (_campaign_id,_user_id,_delta,trim(_reason),auth.uid());
  PERFORM lucky_draw_audit('leaderboard_referral_adjusted', _campaign_id, jsonb_build_object('user_id',_user_id,'count',_cur),
    jsonb_build_object('user_id',_user_id,'delta',_delta,'count',_cur+_delta,'reason',trim(_reason)));
END $$;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_history(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public, extensions AS $$
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'action',a.action,'at',a.created_at,
      'by',coalesce(s.full_name, s.email, a.actor_id::text),'before',a.before_state,'after',a.after_state) ORDER BY a.created_at DESC),'[]'::jsonb)
    FROM (SELECT * FROM audit_logs WHERE target_table='lucky_draw_campaigns' AND target_id=_campaign_id ORDER BY created_at DESC LIMIT 500) a
    LEFT JOIN staff_users s ON s.auth_user_id=a.actor_id);
END $$;

CREATE OR REPLACE FUNCTION public.staff_lucky_draw_overview(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public, extensions AS $$
DECLARE _r jsonb;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  SELECT jsonb_build_object(
    'enrolled', count(*), 'total_entries', (SELECT count(*) FROM lucky_draw_tickets WHERE campaign_id=_campaign_id),
    'enrolments', coalesce(jsonb_agg(jsonb_build_object('user_id',s.user_id,'entry_no',s.entry_no,'full_name',s.full_name,'phone',s.phone,
       'referrals',s.referrals,'real_referrals',l.real_referrals,'adjustment',l.adjustment,'lb_referrals',l.referrals,'lb_rank',l.rank,
       'rank',s.rank,'enrolled_at',s.enrolled_at,
       'tickets',(SELECT coalesce(jsonb_agg(t.ticket_no ORDER BY t.ticket_no),'[]'::jsonb) FROM lucky_draw_tickets t WHERE t.campaign_id=_campaign_id AND t.user_id=s.user_id),
       'entries',(SELECT count(*) FROM lucky_draw_tickets t WHERE t.campaign_id=_campaign_id AND t.user_id=s.user_id)) ORDER BY l.rank), '[]'::jsonb))
  INTO _r FROM lucky_draw_standings(_campaign_id) s JOIN lucky_draw_lb_standings(_campaign_id) l ON l.user_id=s.user_id;
  RETURN _r || jsonb_build_object('winners', lucky_draw_winners_json(_campaign_id,false));
END $$;

-- Customer: only the published snapshot; leaderboard shows final count only
CREATE OR REPLACE FUNCTION public.customer_lucky_draw_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c lucky_draw_campaigns; me record; lb record; _cnt int;
BEGIN
  SELECT * INTO c FROM lucky_draw_campaigns WHERE is_active;
  IF c.id IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) INTO _cnt FROM lucky_draw_enrolments WHERE campaign_id=c.id;
  SELECT * INTO me FROM lucky_draw_standings(c.id) s WHERE s.user_id=auth.uid();
  SELECT * INTO lb FROM lucky_draw_lb_standings(c.id) s WHERE s.user_id=auth.uid();
  RETURN jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'banner_url',c.banner_url,'start_at',c.start_at,'end_at',c.end_at,
    'status', CASE WHEN now() > c.end_at THEN 'ended' WHEN now() < c.start_at THEN 'upcoming' ELSE 'active' END,
    'enrolment_open', now() BETWEEN c.start_at AND c.end_at AND c.draw_executed_at IS NULL,
    'enrolment_target',c.enrolment_target,'enrolled_count',CASE WHEN c.show_enrolled_count THEN _cnt END,
    'show_leaderboard',c.show_leaderboard,'referral_bonus_enabled',c.referral_bonus_enabled,'winners_published',c.winners_published,
    'my', CASE WHEN me.user_id IS NULL THEN NULL ELSE jsonb_build_object('entry_no',me.entry_no,'referrals',lb.referrals,
      'entries',(SELECT count(*) FROM lucky_draw_tickets t WHERE t.campaign_id=c.id AND t.user_id=auth.uid()),'rank',lb.rank,
      'tickets',(SELECT coalesce(jsonb_agg(jsonb_build_object('ticket_no',t.ticket_no,'type',t.ticket_type,
          'friend_name',CASE WHEN t.referred_user_id IS NOT NULL THEN lucky_draw_display_name(fu.full_name) END,'created_at',t.created_at) ORDER BY t.ticket_no),'[]'::jsonb)
        FROM lucky_draw_tickets t LEFT JOIN users fu ON fu.id=t.referred_user_id WHERE t.campaign_id=c.id AND t.user_id=auth.uid())) END,
    'prizes',(SELECT coalesce(jsonb_agg(jsonb_build_object('type',prize_type,'name',name,'photo_url',photo_url,'value_inr',value_inr,'quantity',quantity,'rank_from',rank_from,'rank_to',rank_to) ORDER BY prize_type, sort_no, rank_from),'[]'::jsonb) FROM lucky_draw_prizes WHERE campaign_id=c.id),
    'winners', CASE WHEN c.winners_published THEN coalesce(
      (SELECT jsonb_agg(x - 'id' - 'prize_id' - 'offline' - 'entries' - 'referrals' - 'user_id' - 'full_name' - 'note') FROM jsonb_array_elements(c.published_winners) x),'[]'::jsonb) END);
END $$;

CREATE OR REPLACE FUNCTION public.customer_lucky_draw_leaderboard(_limit int DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE c lucky_draw_campaigns;
BEGIN
  SELECT * INTO c FROM lucky_draw_campaigns WHERE is_active;
  IF c.id IS NULL OR NOT c.show_leaderboard THEN RETURN '[]'::jsonb; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('rank',rank,'name',lucky_draw_display_name(full_name),'referrals',referrals,'is_me',user_id=auth.uid()) ORDER BY rank),'[]'::jsonb)
    FROM lucky_draw_lb_standings(c.id) WHERE rank <= least(greatest(_limit,1),500));
END $$;

REVOKE ALL ON FUNCTION public.staff_lucky_draw_generate_leaderboard(uuid), public.staff_lucky_draw_clear_draft(uuid,text),
  public.staff_lucky_draw_set_winner(uuid,uuid,uuid,uuid,text,text), public.staff_lucky_draw_update_winner(uuid,text,text,text),
  public.staff_lucky_draw_remove_winner(uuid), public.staff_lucky_draw_adjust_referrals(uuid,uuid,int,text),
  public.staff_lucky_draw_history(uuid), public.lucky_draw_mask_phone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_lucky_draw_generate_leaderboard(uuid), public.staff_lucky_draw_clear_draft(uuid,text),
  public.staff_lucky_draw_set_winner(uuid,uuid,uuid,uuid,text,text), public.staff_lucky_draw_update_winner(uuid,text,text,text),
  public.staff_lucky_draw_remove_winner(uuid), public.staff_lucky_draw_adjust_referrals(uuid,uuid,int,text),
  public.staff_lucky_draw_history(uuid) TO authenticated;

-- Existing published campaigns keep showing their current winners
UPDATE public.lucky_draw_campaigns SET published_winners = public.lucky_draw_winners_json(id,true), winners_published_at = coalesce(winners_published_at, updated_at)
WHERE winners_published;
UPDATE public.lucky_draw_campaigns c SET leaderboard_generated_at = c.draw_executed_at
WHERE EXISTS (SELECT 1 FROM public.lucky_draw_winners w WHERE w.campaign_id=c.id AND w.prize_type='leaderboard');
