-- All fixtures are rolled back within the exception subtransaction.
DO $test$
DECLARE sa uuid; u uuid; campaign uuid; prize uuid; award public.lucky_draw_coupon_awards; cat uuid; result record; blocked boolean; paid_order text:= 'regression_paid_'||gen_random_uuid(); unpaid_order text:= 'regression_unpaid_'||gen_random_uuid();
BEGIN
 BEGIN
  SELECT auth_user_id INTO sa FROM public.staff_users WHERE role='super_admin' AND status='active' LIMIT 1;
  u:='d7d8daaa-0172-4af0-b2fc-c1f802a25b31';
  SELECT id INTO cat FROM public.service_categories WHERE slug='home-cleaning';
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',sa,'role','authenticated')::text,true);
  CREATE TEMP TABLE minute_only_booking(price numeric,discount_amount numeric,gst_percent numeric,travel_fee numeric,travel_fee_gst numeric,total_amount numeric,gst_amount numeric,coupon_id uuid,user_id uuid,service_duration_minutes integer,service_category_id uuid) ON COMMIT DROP;
  CREATE TRIGGER amounts BEFORE INSERT ON minute_only_booking FOR EACH ROW EXECUTE FUNCTION public.bookings_finalize_amounts();
  CREATE TRIGGER guard BEFORE INSERT ON minute_only_booking FOR EACH ROW EXECUTE FUNCTION public.lucky_draw_booking_coupon_guard();
  INSERT INTO public.lucky_draw_campaigns(title,start_at,end_at,is_active) VALUES('Rollback paid coupon regression',now()-interval '2 days',now()-interval '1 day',false) RETURNING id INTO campaign;
  INSERT INTO public.lucky_draw_prizes(campaign_id,prize_type,name,quantity) VALUES(campaign,'lucky_draw','Free 1 hour Booking',1) RETURNING id INTO prize;
  PERFORM public.staff_lucky_draw_set_winner(campaign,NULL,prize,u,NULL,NULL);
  PERFORM public.staff_lucky_draw_publish(campaign,true);
  SELECT * INTO STRICT award FROM public.lucky_draw_coupon_awards WHERE campaign_id=campaign;
  INSERT INTO minute_only_booking(price,discount_amount,gst_percent,travel_fee,travel_fee_gst,coupon_id,user_id,service_duration_minutes,service_category_id) VALUES(289,144.5,5,0,0,award.coupon_id,u,120,cat);
  SELECT * INTO result FROM minute_only_booking;
  ASSERT result.total_amount=152 AND result.gst_amount=7.5,'Two hours with one free hour must total ₹152 at 5% GST';
  blocked:=false;
  BEGIN
   INSERT INTO minute_only_booking(price,discount_amount,gst_percent,travel_fee,travel_fee_gst,coupon_id,user_id,service_duration_minutes,service_category_id) VALUES(289,149,5,0,0,award.coupon_id,u,120,cat);
  EXCEPTION WHEN raise_exception THEN blocked:=true; END;
  ASSERT blocked,'Mismatched coupon discount accepted';
  INSERT INTO public.payment_intents(user_id,razorpay_order_id,razorpay_payment_id,amount,currency,payload,status) VALUES(u,paid_order,'regression_payment',15200,'INR','{}','needs_staff_attention');
  INSERT INTO public.coupon_redemptions(coupon_id,user_id,razorpay_order_id,base_amount,discount_amount,status,created_at) VALUES(award.coupon_id,u,paid_order,289,144.5,'reserved',now()-interval '1 hour'),(award.coupon_id,u,unpaid_order,289,144.5,'reserved',now()-interval '1 hour');
  PERFORM public.coupon_reconcile_user_reservations(u);
  ASSERT (SELECT status='reserved' FROM public.coupon_redemptions WHERE razorpay_order_id=paid_order),'Paid recovery coupon was released';
  ASSERT (SELECT status='released' FROM public.coupon_redemptions WHERE razorpay_order_id=unpaid_order),'Unpaid abandoned checkout not released';
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback regression fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;
