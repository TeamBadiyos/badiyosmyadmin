DO $repair$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('public.coupon_reconcile_user_reservations(uuid)'::regprocedure);
 n:=replace(d,'AND created_at < now() - interval ''10 minutes'';','AND created_at < now() - interval ''10 minutes''
     AND NOT EXISTS (
       SELECT 1 FROM public.payment_intents pi
       WHERE pi.user_id = coupon_redemptions.user_id
         AND pi.razorpay_order_id = coupon_redemptions.razorpay_order_id
         AND NULLIF(pi.razorpay_payment_id, '''') IS NOT NULL
     );');
 IF n=d THEN RAISE EXCEPTION 'Expected reservation cleanup marker missing'; END IF;
 EXECUTE n;
END $repair$;