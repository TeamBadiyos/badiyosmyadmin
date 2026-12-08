-- Rollback-only: does not leave changed content, media links or audit records.
BEGIN;
CREATE TEMP TABLE hero_other_services AS
SELECT section_type, city_id, payload FROM homepage_sections WHERE section_type <> 'clean_content';
CREATE TEMP TABLE hero_other_contracts AS
SELECT service_key, app_service_content(service_key,NULL) AS content FROM unnest(ARRAY['wash','solar','courier']) service_key;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"ad3ac608-46a5-49b4-8acc-ec39b043da20"}',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE city uuid := 'a689c0f7-8356-4848-ae4a-af73ab52d041'; p jsonb; j jsonb;
  video text := 'https://api.badiyos.com/storage/v1/object/public/catalog-images/service-content/clean/a689c0f7-8356-4848-ae4a-af73ab52d041/hero-video-regression.mp4';
BEGIN
  p := (staff_get_service_content('clean',city))->'content';
  IF p IS NULL THEN RAISE EXCEPTION 'Existing content missing'; END IF;
  p := jsonb_set(p,'{hero,media_type}','"video"');
  p := jsonb_set(p,'{hero,video_url}',to_jsonb(video));
  BEGIN
    PERFORM staff_save_service_content('clean',city,jsonb_set(p,'{hero,image_url}','null'));
    RAISE EXCEPTION 'Missing poster allowed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Video requires a hero image as poster and fallback' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM staff_save_service_content('clean',city,jsonb_set(p,'{hero,video_url}','"https://example.com/hero.mp4"'));
    RAISE EXCEPTION 'External video allowed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Upload an MP4 hero video here' THEN RAISE; END IF;
  END;
  PERFORM staff_save_service_content('clean',city,p);
  j := app_service_content('clean',city);
  IF j->'hero'->>'media_type' <> 'video' OR j->'hero'->>'video_url' <> video
    OR j->'hero'->>'image_url' IS DISTINCT FROM p->'hero'->>'image_url' THEN RAISE EXCEPTION 'Video customer contract failed'; END IF;
  PERFORM staff_save_service_content('clean',city,jsonb_set(p,'{hero,media_type}','"image"'));
  IF app_service_content('clean',city)->'hero'->>'media_type' <> 'image' THEN RAISE EXCEPTION 'Image switch failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM audit_logs WHERE action='save_clean_content' AND actor_id=auth.uid() AND created_at>=now()) THEN RAISE EXCEPTION 'Save audit missing'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SET LOCAL ROLE anon;
DO $$ DECLARE j jsonb; s text; BEGIN
  j := app_service_content('clean',NULL);
  IF j->'hero'->>'media_type' <> 'image' THEN RAISE EXCEPTION 'Legacy image default failed'; END IF;
  FOR s IN SELECT unnest(ARRAY['wash','solar','courier']) LOOP
    j := app_service_content(s,NULL);
    IF j->>'service_key' <> s THEN RAISE EXCEPTION 'Other service read failed: %',s; END IF;
  END LOOP;
  BEGIN
    PERFORM staff_save_service_content('clean',NULL,'{}');
    RAISE EXCEPTION 'Anon can save';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM hero_other_contracts WHERE content IS DISTINCT FROM app_service_content(service_key,NULL)) THEN RAISE EXCEPTION 'Other customer contracts changed'; END IF;
  IF EXISTS ((SELECT section_type,city_id,payload FROM homepage_sections WHERE section_type<>'clean_content') EXCEPT (SELECT * FROM hero_other_services)) THEN RAISE EXCEPTION 'Other settings changed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='catalog-images' AND public AND 'video/mp4'=ANY(allowed_mime_types)) THEN RAISE EXCEPTION 'Public MP4 bucket missing'; END IF;
END $$;
ROLLBACK;