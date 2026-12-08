DO $migration$
DECLARE original text; changed text;
BEGIN
  original := pg_get_functiondef('public.staff_save_service_content(text,uuid,jsonb)'::regprocedure);
  changed := replace(original, 'h := h - ''morning_switch_time'';', $insert$h := h - 'morning_switch_time';
  if _service_key = 'clean' then
    if coalesce(h->>'media_type','image') not in ('image','video') then raise exception 'Choose Image or Video'; end if;
    if coalesce(h->>'media_type','image') = 'video' then
      if nullif(btrim(h->>'image_url'),'') is null then raise exception 'Video requires a hero image as poster and fallback'; end if;
      if coalesce(h->>'video_url','') !~ '^https://api\.badiyos\.com/storage/v1/object/public/catalog-images/service-content/clean/[^/]+/hero-video-[^/]+\.mp4$' then raise exception 'Upload an MP4 hero video here'; end if;
    end if;
    if nullif(h->>'video_url','') is not null and h->>'video_url' !~ '^https://api\.badiyos\.com/storage/v1/object/public/catalog-images/service-content/clean/[^/]+/hero-video-[^/]+\.mp4$' then raise exception 'Upload an MP4 hero video here'; end if;
  end if;$insert$);
  IF changed = original THEN RAISE EXCEPTION 'Save function marker missing'; END IF;
  EXECUTE changed;
  original := pg_get_functiondef('public.app_service_content(text,uuid)'::regprocedure);
  changed := replace(original, 'return case when', $insert$if _service_key = 'clean' then
    result := jsonb_set(result, '{hero}', (result->'hero') || jsonb_build_object(
      'media_type', coalesce(nullif(h->>'media_type',''),'image'),
      'video_url', nullif(h->>'video_url','')));
  end if;
  return case when$insert$);
  IF changed = original THEN RAISE EXCEPTION 'Customer function marker missing'; END IF;
  EXECUTE changed;
END
$migration$;