CREATE OR REPLACE FUNCTION public.staff_lucky_draw_run(_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE c lucky_draw_campaigns; _seed text := encode(extensions.gen_random_bytes(16),'hex'); _enrolled int; p record; i int; _pick record; _won uuid[]; _lucky int := 0;
BEGIN
  PERFORM require_staff(); PERFORM staff_require_super_admin();
  SELECT * INTO c FROM lucky_draw_campaigns WHERE id=_campaign_id FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign not found'; END IF;
  IF c.draw_executed_at IS NOT NULL THEN RAISE EXCEPTION 'Draw already run. Clear draft winners first to run again.'; END IF;
  SELECT count(*) INTO _enrolled FROM lucky_draw_enrolments WHERE campaign_id=_campaign_id;
  IF _enrolled = 0 THEN RAISE EXCEPTION 'No enrolments'; END IF;
  PERFORM lucky_draw_sync_tickets(_campaign_id);
  SELECT coalesce(array_agg(user_id) FILTER (WHERE user_id IS NOT NULL),'{}') INTO _won FROM lucky_draw_winners WHERE campaign_id=_campaign_id AND prize_type='lucky_draw';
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
  PERFORM lucky_draw_audit('lucky_draw_run', _campaign_id, NULL, jsonb_build_object('seed',_seed,'enrolled',_enrolled,'early', now() < c.end_at,'winners',lucky_draw_winners_json(_campaign_id,false)));
  RETURN jsonb_build_object('seed',_seed,'lucky_winners',_lucky,'leaderboard_winners',0);
END $function$;