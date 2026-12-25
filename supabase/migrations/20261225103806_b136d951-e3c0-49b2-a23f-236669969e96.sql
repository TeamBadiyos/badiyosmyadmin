DO $restore$
DECLARE pi public.payment_intents; b public.bookings; bid uuid; actor uuid := 'ad3ac608-46a5-49b4-8acc-ec39b043da20'; before_pi jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.staff_users WHERE auth_user_id=actor AND role='super_admin' AND status='active') THEN RAISE EXCEPTION 'Active restoration actor missing'; END IF;
 SELECT * INTO STRICT pi FROM public.payment_intents WHERE id='46d6ede4-f58b-4518-90f3-63fe6d44f71f' FOR UPDATE;
 before_pi:=to_jsonb(pi);
 IF pi.user_id <> 'd7d8daaa-0172-4af0-b2fc-c1f802a25b31' OR pi.amount<>15200 OR pi.razorpay_order_id<>'order_UGCBWtS1VOE0ll' OR pi.razorpay_payment_id IS DISTINCT FROM 'pay_UGCBjO4URSGTfK' THEN RAISE EXCEPTION 'Paid order snapshot changed'; END IF;
 IF pi.booking_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.coupon_redemptions WHERE razorpay_order_id=pi.razorpay_order_id AND user_id=pi.user_id AND coupon_id='4f7141b8-55e4-44d4-ad03-13221fb15088' AND status='reserved' AND base_amount=289 AND discount_amount=144.50) THEN RAISE EXCEPTION 'Expected reserved coupon missing'; END IF;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',pi.user_id,'role','service_role')::text,true);
 bid:=public.system_fulfill_payment_intent(pi.razorpay_order_id,pi.razorpay_payment_id);
 IF bid IS NULL THEN RAISE EXCEPTION 'Recovery failed'; END IF;
 SELECT * INTO STRICT b FROM public.bookings WHERE id=bid;
 IF b.user_id<>pi.user_id OR b.price<>289 OR b.discount_amount<>144.50 OR b.total_amount<>152 OR b.coupon_id IS DISTINCT FROM '4f7141b8-55e4-44d4-ad03-13221fb15088'::uuid OR b.service_duration_minutes<>120 OR b.scheduled_date IS DISTINCT FROM '2026-12-25'::date OR b.scheduled_time_slot IS DISTINCT FROM pi.payload->>'scheduled_time_slot' THEN RAISE EXCEPTION 'Restored booking differs from paid checkout'; END IF;
 IF (SELECT count(*) FROM public.bookings WHERE razorpay_order_id=pi.razorpay_order_id)<>1 THEN RAISE EXCEPTION 'Duplicate booking'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.coupon_redemptions WHERE razorpay_order_id=pi.razorpay_order_id AND booking_id=bid AND status='applied') THEN RAISE EXCEPTION 'Coupon not applied'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_intents WHERE id=pi.id AND booking_id=bid AND status='fulfilled') THEN RAISE EXCEPTION 'Payment not fulfilled'; END IF;
 IF public.system_fulfill_payment_intent(pi.razorpay_order_id,pi.razorpay_payment_id) IS DISTINCT FROM bid THEN RAISE EXCEPTION 'Recovery is not idempotent'; END IF;
 UPDATE public.payment_intents SET last_error=NULL WHERE id=pi.id AND booking_id=bid AND status='fulfilled';
 INSERT INTO public.audit_logs(actor_id,action,target_table,target_id,before_state,after_state) VALUES(actor,'staff_restore_paid_lucky_draw_booking','bookings',bid,before_pi,jsonb_build_object('booking',to_jsonb(b),'payment_intent_id',pi.id,'reason','User requested Build & Restore after prize coupon duration field failure','paid_amount',152));
END $restore$;