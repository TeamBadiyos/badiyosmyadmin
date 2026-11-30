INSERT INTO public.partner_business_lines(key,label,sort_order)
VALUES ('solar','Solar',6)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.partner_plan_lines(plan_id,line_key,enabled,pct)
SELECT id,'solar',false,0 FROM public.partner_commission_plans
ON CONFLICT (plan_id,line_key) DO NOTHING;

DO $patch$
DECLARE definition text; anchor text := '  FOR _l IN SELECT * FROM jsonb_array_elements';
BEGIN
  definition := pg_get_functiondef('public.staff_partner_plan_upsert(jsonb)'::regprocedure);
  IF position(anchor IN definition)=0 THEN RAISE EXCEPTION 'Plan upsert anchor not found'; END IF;
  IF position('Solar default business line' IN definition)=0 THEN
    definition := replace(definition,anchor,
      E'  -- Solar default business line; preserve explicitly saved settings.\n  INSERT INTO public.partner_plan_lines(plan_id,line_key,enabled,pct)\n  VALUES (_id,''solar'',false,0) ON CONFLICT (plan_id,line_key) DO NOTHING;\n' || anchor);
    EXECUTE definition;
  END IF;
END $patch$;

DO $verify$
BEGIN
 IF EXISTS (SELECT 1 FROM public.partner_commission_plans p LEFT JOIN public.partner_plan_lines l ON l.plan_id=p.id AND l.line_key='solar' WHERE l.plan_id IS NULL OR l.enabled OR l.pct<>0) THEN RAISE EXCEPTION 'Solar plan defaults failed'; END IF;
 IF EXISTS (SELECT 1 FROM public.service_flags WHERE service_key='solar' AND status<>'coming_soon') THEN RAISE EXCEPTION 'Solar must remain Coming Soon'; END IF;
END $verify$;