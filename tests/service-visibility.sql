-- Rollback-only regression: no test settings or audit records persist.
BEGIN;
CREATE TEMP TABLE visibility_baseline AS
SELECT (SELECT count(*) FROM bookings) bookings,
       (SELECT count(*) FROM products) products,
       (SELECT count(*) FROM lucky_draw_enrolments) enrolments,
       (SELECT count(*) FROM lucky_draw_tickets) tickets,
       (SELECT md5(coalesce(string_agg(to_jsonb(w)::text,',' ORDER BY id),'')) FROM lucky_draw_winners w) winners;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM service_flags WHERE service_key='clean' AND status<>'live') THEN RAISE EXCEPTION 'Maid must be Live'; END IF;
 IF (SELECT count(*) FROM service_flags WHERE service_key IN ('wash','solar','store','food','courier') AND status='hidden') <> 5 THEN RAISE EXCEPTION 'Five other services must be Hidden'; END IF;
 IF (SELECT show_contest_in_rewards FROM app_config WHERE id=1) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Contest must be OFF'; END IF;
 IF has_function_privilege('anon','public.staff_set_global_visibility(text,text,boolean,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.staff_set_global_visibility(text,text,boolean,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Customer can call writer'; END IF;
END $$;
SET LOCAL ROLE anon;
DO $$ DECLARE j jsonb; BEGIN
 j := app_visibility_settings();
 IF j->>'show_contest_in_rewards' <> 'false' THEN RAISE EXCEPTION 'Customer contest read failed'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(j->'services') s WHERE s->>'city'='Latur' AND s->>'status'='hidden') <> 5 THEN RAISE EXCEPTION 'Customer hidden read failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j->'services') s WHERE s->>'service_key'='clean' AND s->>'status'='live' AND s->>'visible'='true') THEN RAISE EXCEPTION 'Customer Maid read failed'; END IF;
 BEGIN UPDATE app_config SET show_contest_in_rewards=true WHERE id=1; RAISE EXCEPTION 'Customer can update contest'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
DO $$ DECLARE j jsonb; BEGIN
 BEGIN PERFORM staff_set_global_visibility('wash','live',NULL,'00000000-0000-0000-0000-000000000000'); RAISE EXCEPTION 'Invalid staff allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 j := staff_set_global_visibility('wash','live',NULL,'ad3ac608-46a5-49b4-8acc-ec39b043da20');
 IF NOT EXISTS(SELECT 1 FROM service_flags WHERE service_key='wash' AND status='live' AND is_active) THEN RAISE EXCEPTION 'One click service save failed'; END IF;
 PERFORM staff_set_global_visibility('wash','hidden',NULL,'ad3ac608-46a5-49b4-8acc-ec39b043da20');
 PERFORM staff_set_global_visibility(NULL,NULL,true,'ad3ac608-46a5-49b4-8acc-ec39b043da20');
 IF (SELECT show_contest_in_rewards FROM app_config WHERE id=1) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Contest save failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM audit_logs WHERE action='rewards_contest_visibility_change' AND actor_id='ad3ac608-46a5-49b4-8acc-ec39b043da20' AND after_state->>'show_contest_in_rewards'='true' AND created_at>=now()) THEN RAISE EXCEPTION 'Contest audit missing'; END IF;
 IF EXISTS(SELECT 1 FROM visibility_baseline b WHERE b.bookings<>(SELECT count(*) FROM bookings) OR b.products<>(SELECT count(*) FROM products) OR b.enrolments<>(SELECT count(*) FROM lucky_draw_enrolments) OR b.tickets<>(SELECT count(*) FROM lucky_draw_tickets) OR b.winners<>(SELECT md5(coalesce(string_agg(to_jsonb(w)::text,',' ORDER BY id),'')) FROM lucky_draw_winners w)) THEN RAISE EXCEPTION 'Business or contest data changed'; END IF;
END $$;
ROLLBACK;