-- Subtransaction rollback checks: settings and audit rows never persist.
DO $$
DECLARE before_flags jsonb; after_flags jsonb; before_customer jsonb; before_audits bigint; claims text; business jsonb;
BEGIN
 SELECT jsonb_agg(to_jsonb(f) ORDER BY id) INTO before_flags FROM public.service_flags f;
 before_customer:=public.app_visibility_settings();
 SELECT count(*) INTO before_audits FROM public.audit_logs;
 business:=jsonb_build_object('bookings',(SELECT count(*) FROM public.bookings),'orders',(SELECT count(*) FROM public.merchant_orders),'courier',(SELECT count(*) FROM public.courier_orders));
 IF EXISTS(SELECT 1 FROM public.service_flags WHERE show_in_command_center IS DISTINCT FROM (service_key='clean') AND service_key IN ('clean','wash','solar','store','food','courier')) THEN RAISE EXCEPTION 'Initial CC controls wrong'; END IF;
 IF has_function_privilege('anon','public.staff_set_cc_service_visibility(text,boolean,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.staff_set_cc_service_visibility(text,boolean,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Writer exposed to clients'; END IF;
 claims:=current_setting('request.jwt.claims',true);
 BEGIN
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  BEGIN PERFORM public.staff_set_cc_service_visibility('wash',true,'00000000-0000-0000-0000-000000000000'); RAISE EXCEPTION 'Invalid staff accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.staff_set_cc_service_visibility('wash',true,'ad3ac608-46a5-49b4-8acc-ec39b043da20');
  IF NOT EXISTS(SELECT 1 FROM public.service_flags WHERE service_key='wash' AND show_in_command_center) THEN RAISE EXCEPTION 'Enable failed'; END IF;
  IF public.app_visibility_settings() IS DISTINCT FROM before_customer THEN RAISE EXCEPTION 'Customer status changed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.audit_logs WHERE action='cc_service_visibility_change' AND after_state->>'show_in_command_center'='true' AND created_at>=now()) THEN RAISE EXCEPTION 'Audit missing'; END IF;
  PERFORM public.staff_set_cc_service_visibility('clean_parent',false,'ad3ac608-46a5-49b4-8acc-ec39b043da20');
  IF EXISTS(SELECT 1 FROM public.service_flags WHERE service_key IN ('clean','wash','solar') AND show_in_command_center) THEN RAISE EXCEPTION 'Parent OFF failed'; END IF;
  PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
  BEGIN PERFORM public.staff_set_cc_service_visibility('clean',true,'ad3ac608-46a5-49b4-8acc-ec39b043da20'); RAISE EXCEPTION 'Client role accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE SQLSTATE 'ZX001' USING MESSAGE='rollback visibility fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 PERFORM set_config('request.jwt.claims',coalesce(claims,''),true);
 SELECT jsonb_agg(to_jsonb(f) ORDER BY id) INTO after_flags FROM public.service_flags f;
 IF after_flags IS DISTINCT FROM before_flags OR (SELECT count(*) FROM public.audit_logs)<>before_audits THEN RAISE EXCEPTION 'Fixtures persisted'; END IF;
 IF business IS DISTINCT FROM jsonb_build_object('bookings',(SELECT count(*) FROM public.bookings),'orders',(SELECT count(*) FROM public.merchant_orders),'courier',(SELECT count(*) FROM public.courier_orders)) THEN RAISE EXCEPTION 'Business data changed'; END IF;
END $$;
