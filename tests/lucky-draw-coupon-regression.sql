-- Run through the migration tool as a rollback-only regression suite.
-- No test grants, pushes, winners, payments or account changes persist.
BEGIN;
DO $test$
DECLARE c uuid; pd uuid; pl uuid; freep uuid; u1 uuid; u2 uuid; sa uuid; w uuid; w2 uuid; cid uuid;
 a public.lucky_draw_coupon_awards; q jsonb; at_time timestamptz; blocked boolean; tk int; wallets int; referrals int;
BEGIN
 SELECT auth_user_id INTO sa FROM public.staff_users WHERE role='super_admin' AND status='active' LIMIT 1;
 SELECT id INTO u1 FROM public.users WHERE phone IS NOT NULL AND deleted_at IS NULL ORDER BY created_at LIMIT 1;
 SELECT id INTO u2 FROM public.users WHERE phone IS NOT NULL AND deleted_at IS NULL AND id<>u1 ORDER BY created_at LIMIT 1;
 ASSERT sa IS NOT NULL AND u1 IS NOT NULL AND u2 IS NOT NULL, 'Regression accounts unavailable';
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);
 -- No delivery escapes the rollback; also avoid creating test requests for real devices.
 DELETE FROM public.device_tokens WHERE user_type='customer' AND user_id IN(u1,u2);
 SELECT count(*) INTO wallets FROM public.customer_wallet_ledger;
 SELECT count(*) INTO referrals FROM public.referral_transactions;
 INSERT INTO public.lucky_draw_campaigns(title,start_at,end_at,is_active) VALUES('Rollback winner coupon rules',now()-interval '2 days',now()-interval '1 day',false) RETURNING id INTO c;
 INSERT INTO public.lucky_draw_prizes(campaign_id,prize_type,name,quantity) VALUES(c,'lucky_draw','Watch',2) RETURNING id INTO pd;
 INSERT INTO public.lucky_draw_prizes(campaign_id,prize_type,name,quantity,rank_from,rank_to) VALUES(c,'leaderboard','Leaderboard prize',1,1,1) RETURNING id INTO pl;
 INSERT INTO public.lucky_draw_prizes(campaign_id,prize_type,name,quantity) VALUES(c,'lucky_draw','Free 1 hour Booking*',3) RETURNING id INTO freep;
 INSERT INTO public.lucky_draw_enrolments(campaign_id,user_id,entry_no) VALUES(c,u1,'BDY-CP-1'),(c,u2,'BDY-CP-2');
 INSERT INTO public.lucky_draw_referral_adjustments(campaign_id,user_id,delta,reason) VALUES(c,u1,100000,'Rollback rank test');
 INSERT INTO public.lucky_draw_winners(campaign_id,prize_id,user_id,prize_type) VALUES(c,pd,u1,'lucky_draw');
 -- Pure leaderboard rank: Lucky Draw winner is still rank 1 and eligible.
 PERFORM public.staff_lucky_draw_generate_leaderboard(c);
 ASSERT (SELECT user_id FROM public.lucky_draw_winners WHERE campaign_id=c AND prize_type='leaderboard' AND rank=1)=u1, 'Lucky Draw winner skipped by leaderboard';
 -- Add/change accepts cross-list win, but rejects another prize in the same list.
 blocked:=false; BEGIN PERFORM public.lucky_draw_assert_unique_winner(c,u1,NULL,NULL,'leaderboard'); EXCEPTION WHEN others THEN blocked:=true; END;
 ASSERT blocked, 'One person received two leaderboard prizes';
 w:=public.staff_lucky_draw_set_winner(c,NULL,freep,u2,NULL,NULL);
 w2:=public.staff_lucky_draw_set_winner(c,NULL,freep,NULL,'Offline fixture','+919000000001');
 SELECT count(*) INTO tk FROM public.lucky_draw_tickets WHERE campaign_id=c;
 PERFORM public.staff_lucky_draw_publish(c,true);
 SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE campaign_id=c AND user_id=u2;
 ASSERT a.id IS NOT NULL, 'Publish did not issue personal coupon'; cid:=a.coupon_id; at_time:=a.published_at;
 ASSERT a.expires_at=at_time+interval '30 days', 'Validity is not 30 days from publish';
 ASSERT (SELECT discount_type='free_minutes' AND discount_value=60 AND per_user_limit=1 AND total_usage_limit=1 FROM public.coupons WHERE id=cid), 'Coupon is not single-use free one hour';
 ASSERT (SELECT status='available' AND expires_at=a.expires_at FROM public.customer_coupons WHERE coupon_id=cid AND user_id=u2), 'Customer grant missing or expiry changed';
 ASSERT a.notification_request_id IS NULL AND a.notification_sent_at IS NULL, 'No-device winner incorrectly notified';
 q:=public.coupon_quote_core(u2,(SELECT code FROM public.coupons WHERE id=cid),289,120,(SELECT id FROM public.service_categories WHERE slug='home-cleaning'));
 ASSERT (q->>'ok')::boolean AND (q->>'discount')::numeric=144.50, 'Two-hour discount not one booked hour before GST';
 q:=public.coupon_quote_core(u2,(SELECT code FROM public.coupons WHERE id=cid),399,180,(SELECT id FROM public.service_categories WHERE slug='home-cleaning'));
 ASSERT (q->>'discount')::numeric=133.00, 'Three-hour discount not one booked hour';
 q:=public.coupon_quote_core(u2,(SELECT code FROM public.coupons WHERE id=cid),149,60,(SELECT id FROM public.service_categories WHERE slug='home-cleaning'));
 ASSERT (q->>'ok')::boolean IS NOT TRUE AND (q->>'min_duration_minutes')::int=120, 'Minimum two hours not enforced';
 q:=public.coupon_quote_core(u2,(SELECT code FROM public.coupons WHERE id=cid),289,120,(SELECT id FROM public.service_categories WHERE slug='solar-cleaning' LIMIT 1));
 ASSERT (q->>'ok')::boolean IS NOT TRUE, 'Prize coupon works outside Clean Home';
 q:=public.coupon_quote_core(u1,(SELECT code FROM public.coupons WHERE id=cid),289,120,(SELECT id FROM public.service_categories WHERE slug='home-cleaning'));
 ASSERT (q->>'ok')::boolean IS NOT TRUE, 'Coupon usable by another account';
 PERFORM public.staff_lucky_draw_publish(c,true);
 ASSERT (SELECT count(*) FROM public.lucky_draw_coupon_awards WHERE campaign_id=c)=2, 'Duplicate coupon issued on republish';
 ASSERT (SELECT winners_published_at FROM public.lucky_draw_campaigns WHERE id=c)=at_time, 'Republish extends validity';
 blocked:=false; BEGIN PERFORM public.staff_lucky_draw_publish(c,false); EXCEPTION WHEN others THEN blocked:=true; END;
 ASSERT blocked, 'One-time publish can be undone';
 -- Offline expiry is fixed even when phone claim happens later.
 SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE campaign_id=c AND user_id IS NULL;
 ASSERT EXISTS(SELECT 1 FROM public.coupon_phone_grants WHERE coupon_id=a.coupon_id AND phone10='9000000001'), 'Offline phone grant missing';
 PERFORM public.coupon_convert_phone_grants(u1,a.recipient_phone);
 ASSERT (SELECT user_id=u1 AND expires_at=a.expires_at FROM public.customer_coupons WHERE coupon_id=a.coupon_id), 'Offline claim resets expiry';
 -- Change recipient only in draft: old coupon is cancelled at latest publish.
 PERFORM public.staff_lucky_draw_set_winner(c,w,freep,NULL,'Replacement fixture','+919000000002');
 ASSERT (SELECT cancelled_at IS NULL FROM public.lucky_draw_coupon_awards WHERE coupon_id=cid), 'Draft edit cancelled live coupon early';
 PERFORM public.staff_lucky_draw_publish(c,true);
 ASSERT (SELECT cancelled_at IS NOT NULL FROM public.lucky_draw_coupon_awards WHERE coupon_id=cid), 'Replaced unused coupon not cancelled';
 ASSERT (SELECT NOT is_active FROM public.coupons WHERE id=cid), 'Old cancelled coupon still active';
 ASSERT (SELECT count(*) FROM public.lucky_draw_coupon_awards WHERE campaign_id=c)=3, 'Replacement coupon not issued exactly once';
 -- Used coupons must not be deactivated by latest edits.
 SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE campaign_id=c AND user_id=u1 AND cancelled_at IS NULL;
 UPDATE public.customer_coupons SET status='used',used_at=now() WHERE coupon_id=a.coupon_id;
 PERFORM public.staff_lucky_draw_set_winner(c,w2,freep,NULL,'Used replacement','+919000000003');
 PERFORM public.staff_lucky_draw_publish(c,true);
 ASSERT (SELECT cancelled_at IS NULL AND used_once_at IS NOT NULL FROM public.lucky_draw_coupon_awards WHERE id=a.id), 'Used award cancelled';
 ASSERT (SELECT is_active FROM public.coupons WHERE id=a.coupon_id), 'Used coupon touched';
 UPDATE public.lucky_draw_coupon_awards SET expires_at=now()-interval '1 second' WHERE id=a.id;
 -- Test expiry on an UNUSED issued replacement.
 SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE campaign_id=c AND recipient_phone='+919000000003';
 UPDATE public.coupons SET valid_until=now()-interval '1 second' WHERE id=a.coupon_id;
 UPDATE public.lucky_draw_coupon_awards SET expires_at=now()-interval '1 second' WHERE id=a.id;
 q:=public.coupon_quote_core(u2,(SELECT code FROM public.coupons WHERE id=a.coupon_id),289,120,(SELECT id FROM public.service_categories WHERE slug='home-cleaning'));
 ASSERT q->>'reason'='expired', 'Expired coupon still works';
 ASSERT EXISTS(SELECT 1 FROM jsonb_array_elements(public.staff_lucky_draw_coupon_status(c)) x WHERE x->>'id'=a.id::text AND x->>'coupon_status'='Expired'), 'Expired status missing';
 ASSERT (SELECT count(*) FROM public.lucky_draw_tickets WHERE campaign_id=c)=tk, 'Tickets changed';
 ASSERT (SELECT count(*) FROM public.customer_wallet_ledger)=wallets, 'Wallet changed';
 ASSERT (SELECT count(*) FROM public.referral_transactions)=referrals, 'Referrals changed';
 ASSERT EXISTS(SELECT 1 FROM public.audit_logs WHERE target_id=c AND action='winner_coupon_issued'), 'Coupon issue history missing';
 ASSERT NOT has_function_privilege('anon','public.staff_lucky_draw_coupon_status(uuid)','EXECUTE'), 'Anonymous staff access';
 ASSERT NOT has_function_privilege('authenticated','public.lucky_draw_issue_coupons(uuid,timestamptz)','EXECUTE'), 'Client can issue coupons';
 ASSERT NOT has_table_privilege('authenticated','public.lucky_draw_coupon_awards','INSERT'), 'Client can write awards';
 RAISE NOTICE 'PASS: rank independence, list uniqueness, publish, 60-minute rate, 120-minute minimum, service/account isolation, 30-day expiry, offline claim, duplicate safety, replacements, used protection, audit and unchanged money/referrals';
END $test$;
ROLLBACK;