CREATE OR REPLACE FUNCTION public.refund_low_balance_requeue()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _err text;
BEGIN
  IF NEW.refund_status = 'failed' THEN
    _err := COALESCE(to_jsonb(NEW)->>'refund_error', to_jsonb(NEW)->>'refund_reason', '');
    IF _err ILIKE '%enough balance%' OR _err ILIKE '%insufficient%balance%' THEN
      NEW.refund_status := 'pending';
      NEW.refund_next_attempt_at := now() + interval '1 day';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS zz_refund_low_balance_requeue ON public.bookings;
CREATE TRIGGER zz_refund_low_balance_requeue BEFORE INSERT OR UPDATE OF refund_status ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.refund_low_balance_requeue();
DROP TRIGGER IF EXISTS zz_refund_low_balance_requeue ON public.courier_orders;
CREATE TRIGGER zz_refund_low_balance_requeue BEFORE INSERT OR UPDATE OF refund_status ON public.courier_orders
FOR EACH ROW EXECUTE FUNCTION public.refund_low_balance_requeue();
DROP TRIGGER IF EXISTS zz_refund_low_balance_requeue ON public.merchant_orders;
CREATE TRIGGER zz_refund_low_balance_requeue BEFORE INSERT OR UPDATE OF refund_status ON public.merchant_orders
FOR EACH ROW EXECUTE FUNCTION public.refund_low_balance_requeue();
REVOKE EXECUTE ON FUNCTION public.refund_low_balance_requeue() FROM public, anon, authenticated;