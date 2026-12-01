-- Rolled back. Draft/publish, one prize per person, leaderboard-only adjustments.
BEGIN;
DO $t$
DECLARE c uuid; p uuid; u1 uuid; u2 uuid; w uuid; _tk int; _st jsonb; _lb jsonb; ok boolean;
BEGIN
  SELECT id INTO u1 FROM users WHERE phone IS NOT NULL AND deleted_at IS NULL ORDER BY created_at LIMIT 1;
  SELECT id INTO u2 FROM users WHERE phone IS NOT NULL AND deleted_at IS NULL AND id<>u1 ORDER BY created_at LIMIT 1;
  UPDATE lucky_draw_campaigns SET is_active=false WHERE is_active;
  INSERT INTO lucky_draw_campaigns(title,start_at,end_at,is_active) VALUES ('T',now()-interval '2 day',now()-interval '1 day',true) RETURNING id INTO c;
  INSERT INTO lucky_draw_prizes(campaign_id,prize_type,name,quantity) VALUES (c,'lucky_draw','Watch',2) RETURNING id INTO p;
  INSERT INTO lucky_draw_enrolments(campaign_id,user_id,entry_no) VALUES (c,u1,'BDY-1'),(c,u2,'BDY-2');
  INSERT INTO lucky_draw_tickets(campaign_id,user_id,ticket_no) VALUES (c,u1,'BDY-1'),(c,u2,'BDY-2');
  ASSERT encode(extensions.gen_random_bytes(4),'hex') IS NOT NULL;
  INSERT INTO lucky_draw_winners(campaign_id,prize_id,user_id,prize_type) VALUES (c,p,u1,'lucky_draw') RETURNING id INTO w;
  -- draft not visible
  _st := customer_lucky_draw_status(); ASSERT _st->'winners' = 'null'::jsonb OR _st->>'winners' IS NULL, 'draft leaked';
  ASSERT _st->>'status'='ended', 'should be ended';
  -- duplicate person blocked
  ok := false; BEGIN PERFORM lucky_draw_assert_unique_winner(c,u1,NULL,NULL); EXCEPTION WHEN others THEN ok := true; END; ASSERT ok, 'dup allowed';
  -- publish snapshot, masked
  UPDATE lucky_draw_campaigns SET winners_published=true, published_winners=lucky_draw_winners_json(c,true) WHERE id=c;
  _st := customer_lucky_draw_status(); ASSERT jsonb_array_length(_st->'winners')=1;
  ASSERT (_st->'winners'->0->>'phone') ~ '^\d{2}X{6}\d{2}$', 'phone not masked';
  -- edit after publish not live until republish
  UPDATE lucky_draw_winners SET user_id=u2 WHERE id=w;
  ASSERT customer_lucky_draw_status()->'winners'->0->>'name' = lucky_draw_display_name((SELECT full_name FROM users WHERE id=u1)), 'edit went live';
  -- adjustment: leaderboard only
  SELECT count(*) INTO _tk FROM lucky_draw_tickets WHERE campaign_id=c;
  INSERT INTO lucky_draw_referral_adjustments(campaign_id,user_id,delta,reason) VALUES (c,u2,3,'test');
  ASSERT (SELECT referrals FROM lucky_draw_lb_standings(c) WHERE user_id=u2) = (SELECT referrals FROM lucky_draw_standings(c) WHERE user_id=u2)+3;
  ASSERT (SELECT rank FROM lucky_draw_lb_standings(c) WHERE user_id=u2)=1;
  ASSERT (SELECT count(*) FROM lucky_draw_tickets WHERE campaign_id=c)=_tk, 'tickets changed';
  ASSERT (SELECT entries FROM lucky_draw_standings(c) WHERE user_id=u2) = 1 + (SELECT referrals FROM lucky_draw_standings(c) WHERE user_id=u2), 'entries changed';
  RAISE NOTICE 'ALL PASS';
END $t$;
ROLLBACK;
