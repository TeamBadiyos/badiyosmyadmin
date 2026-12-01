-- Rollback-only: trigger amounts, cancelled reservations and one-time push queue.
BEGIN;
CREATE TEMP TABLE prize_booking_amounts(price numeric,discount_amount numeric,gst_percent numeric,travel_fee numeric,travel_fee_gst numeric,total_amount numeric,gst_amount numeric,coupon_id uuid,user_id uuid,service_duration_minutes integer,duration_hours numeric,service_category_id uuid) ON COMMIT DROP;
CREATE TRIGGER amounts BEFORE INSERT ON prize_booking_amounts FOR EACH ROW EXECUTE FUNCTION public.bookings_finalize_amounts();
CREATE TRIGGER guard BEFORE INSERT ON prize_booking_amounts FOR EACH ROW EXECUTE FUNCTION public.lucky_draw_booking_coupon_guard();
DO $test$
DECLARE c uuid; p uuid; u uuid; sa uuid; w uuid; a public.lucky_draw_coupon_awards; cat uuid; req bigint; result record; blocked boolean; logs int;
BEGIN
 SELECT auth_user_id INTO sa FROM public.staff_users WHERE role='super_admin' AND status='active' LIMIT 1;
 SELECT id INTO u FROM public.users WHERE phone IS NOT NULL AND deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.staff_users WHERE auth_user_id=users.id) ORDER BY created_at LIMIT 1;
 SELECT id INTO cat FROM public.service_categories WHERE slug='home-cleaning';
 ASSERT sa IS NOT NULL AND u IS NOT NULL AND cat IS NOT NULL, 'Fixture prerequisites unavailable';
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);
 DELETE FROM public.device_tokens WHERE user_type='customer' AND user_id=u;
 INSERT INTO public.lucky_draw_campaigns(title,start_at,end_at,is_active) VALUES('Rollback coupon delivery',now()-interval '2 days',now()-interval '1 day',false) RETURNING id INTO c;
 INSERT INTO public.lucky_draw_prizes(campaign_id,prize_type,name,quantity) VALUES(c,'lucky_draw','Free 1 hour Booking',1) RETURNING id INTO p;
 w:=public.staff_lucky_draw_set_winner(c,NULL,p,u,NULL,NULL);
 PERFORM public.staff_lucky_draw_publish(c,true);
 SELECT * INTO a FROM public.lucky_draw_coupon_awards WHERE campaign_id=c;
 INSERT INTO prize_booking_amounts(price,discount_amount,gst_percent,travel_fee,travel_fee_gst,coupon_id,user_id,service_duration_minutes,service_category_id) VALUES(289,144.5,18,50,9,a.coupon_id,u,120,cat);
 SELECT * INTO result FROM prize_booking_amounts;
 ASSERT result.total_amount=230 AND result.gst_amount=26.5, 'GST is not calculated after discount with existing rounding';
 ASSERT result.travel_fee=50 AND result.travel_fee_gst=9, 'Travel fee discounted';
 blocked:=false;
 BEGIN INSERT INTO prize_booking_amounts(price,discount_amount,gst_percent,travel_fee,travel_fee_gst,coupon_id,user_id,service_duration_minutes,service_category_id) VALUES(289,149,18,50,9,a.coupon_id,u,120,cat); EXCEPTION WHEN others THEN blocked:=true; END;
 ASSERT blocked, 'Incorrect reserved discount accepted';
 -- Fake device is transaction-local; pg_net cannot send its queued request after rollback.
 INSERT INTO public.device_tokens(user_type,user_id,fcm_token,platform) VALUES('customer',u,'rollback-only-prize-test-token','web');
 SELECT notification_request_id INTO req FROM public.lucky_draw_coupon_awards WHERE id=a.id;
 ASSERT req IS NOT NULL, 'Device registration did not queue notification';
 ASSERT (SELECT convert_from(body,'UTF8')::jsonb->>'title' FROM net.http_request_queue WHERE id=req)='🎉 Badhai ho! Aap jeet gaye', 'Notification title differs';
 ASSERT (SELECT convert_from(body,'UTF8')::jsonb->>'body' FROM net.http_request_queue WHERE id=req)='badiyos Lucky Draw me aapne Free 1 Hour Booking jeeta hai. Coupon aapke account me hai — 30 din me use karein.', 'Notification body differs';
 ASSERT (SELECT convert_from(body,'UTF8')::jsonb->'data'->>'route' FROM net.http_request_queue WHERE id=req)='coupons', 'Wrong tap destination';
 PERFORM public.lucky_draw_coupon_notify(a.id);
 ASSERT (SELECT notification_request_id FROM public.lucky_draw_coupon_awards WHERE id=a.id)=req, 'Notification queued twice';
 ASSERT (SELECT notification_sent_at IS NULL FROM public.lucky_draw_coupon_awards WHERE id=a.id), 'Queue incorrectly marked Sent';
 -- Synthetic sender success; no real push is executed or claimed as tested.
 INSERT INTO net._http_response(id,status_code,content) VALUES(req,200,'{"sent":1,"failed":0}');
 PERFORM public.lucky_draw_coupon_sync(c);
 ASSERT (SELECT notification_sent_at IS NOT NULL FROM public.lucky_draw_coupon_awards WHERE id=a.id), 'Confirmed delivery remains pending';
 SELECT count(*) INTO logs FROM public.audit_logs WHERE target_id=c AND action='winner_coupon_notification_sent';
 PERFORM public.lucky_draw_coupon_sync(c);
 ASSERT logs=1 AND (SELECT count(*) FROM public.audit_logs WHERE target_id=c AND action='winner_coupon_notification_sent')=1, 'Sent history duplicated';
 UPDATE public.lucky_draw_coupon_awards SET cancelled_at=now() WHERE id=a.id;
 UPDATE public.coupons SET is_active=false WHERE id=a.coupon_id;
 blocked:=false;
 BEGIN INSERT INTO prize_booking_amounts(price,discount_amount,gst_percent,travel_fee,travel_fee_gst,coupon_id,user_id,service_duration_minutes,service_category_id) VALUES(289,144.5,18,50,9,a.coupon_id,u,120,cat); EXCEPTION WHEN others THEN blocked:=true; END;
 ASSERT blocked, 'Previously reserved cancelled coupon accepted';
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 ASSERT jsonb_array_length(public.app_lucky_draw_coupons())=1, 'Owner cannot read coupon history';
 blocked:=false; BEGIN PERFORM public.staff_lucky_draw_coupon_status(c); EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 ASSERT blocked, 'Customer can read staff status';
 RESET ROLE;
 RAISE NOTICE 'PASS: post-discount GST, travel preservation, mismatched/cancelled reservation rejection, exact push content, token event, single request, confirmed Sent, idempotent History and customer/staff isolation';
END $test$;
ROLLBACK;