-- Run through the approved migration tool; test edits are rolled back.
DO $test$
DECLARE
 cid uuid := public.default_city_id(); cat uuid; q jsonb; baseline jsonb;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.tax_settings WHERE key='solar_gst' AND label='Clean Solar GST' AND rate_pct=18 AND is_active) THEN
  RAISE EXCEPTION 'Solar GST must start at 18 percent and Active';
 END IF;
 SELECT id INTO cat FROM public.service_categories WHERE slug LIKE 'solar-cleaning%' LIMIT 1;
 IF cat IS NULL THEN RAISE EXCEPTION 'Solar category unavailable'; END IF;
 SELECT jsonb_agg(to_jsonb(t) ORDER BY key) INTO baseline FROM public.tax_settings t WHERE key<>'solar_gst';
 IF public.booking_gst_percent(cat)<>18 THEN RAISE EXCEPTION 'Solar must read its 18 percent tax'; END IF;
 BEGIN
  UPDATE public.tax_settings SET rate_pct=12 WHERE key='solar_gst';
  q:=public.app_solar_quote(cid,3);
  IF (q->>'gst_rate')::numeric<>12 THEN RAISE EXCEPTION 'Solar checkout must follow only solar_gst'; END IF;
  IF public.booking_gst_percent((SELECT id FROM public.service_categories WHERE slug='car-bike-wash' LIMIT 1))<>18 THEN RAISE EXCEPTION 'Solar change affected Auto GST'; END IF;
  UPDATE public.tax_settings SET is_active=false WHERE key='solar_gst';
  BEGIN
   PERFORM public.app_solar_quote(cid,3);
   RAISE EXCEPTION 'Inactive Solar GST incorrectly fell back to Auto';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF baseline IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY key) FROM public.tax_settings t WHERE key<>'solar_gst') THEN RAISE EXCEPTION 'Other tax rows changed'; END IF;
  RAISE EXCEPTION 'SOLAR_TAX_TEST_ROLLBACK';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'SOLAR_TAX_TEST_ROLLBACK' THEN RAISE; END IF;
 END;
END $test$;