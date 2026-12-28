DO $fix$
DECLARE original text; patched text;
BEGIN
 original := pg_get_functiondef('public.staff_set_city_ops(uuid,jsonb)'::regprocedure);
 patched := replace(original, 'FROM jsonb_object_keys(_values) k WHERE k LIKE ''solar_%''', 'FROM jsonb_object_keys(_values) AS solar_keys(solar_key) WHERE solar_keys.solar_key LIKE ''solar_%''');
 IF patched = original THEN RAISE EXCEPTION 'Expected ambiguous Solar key check not found'; END IF;
 EXECUTE patched;
END
$fix$;