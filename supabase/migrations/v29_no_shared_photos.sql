-- ─────────────────────────────────────────────────────────────────────────────
--  V29 — agency photos never reach the shared hotel catalog
--
--  What an agency uploads stays with that agency. track_hotel_usage never adds
--  a photo to a shared (verified) catalog hotel any more; the option "Bu şəkli
--  digər agentliklərlə paylaş" is removed from the app. A hotel the agency
--  adds itself is private to it (search_hotels_v10 shows other agencies only
--  verified hotels), so its photo is still kept there and fills in when the
--  agency picks that hotel again. Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.track_hotel_usage(
  p_catalog_id  TEXT    DEFAULT NULL,
  p_name        TEXT    DEFAULT NULL,
  p_city        TEXT    DEFAULT NULL,
  p_country     TEXT    DEFAULT NULL,
  p_stars       INTEGER DEFAULT 5,
  p_meal        TEXT    DEFAULT 'AI',
  p_agency_id   UUID    DEFAULT NULL,
  p_photo_url   TEXT    DEFAULT NULL   -- only for the agency's own private hotel
) RETURNS VOID SECURITY DEFINER SET search_path = public LANGUAGE plpgsql AS $$
DECLARE
  -- A signed-in caller always acts as itself, whatever p_agency_id says
  v_agency uuid := coalesce(auth.uid(), p_agency_id);
  v_photo  text := nullif(trim(coalesce(p_photo_url, '')), '');
BEGIN
  IF p_catalog_id IS NOT NULL THEN
    UPDATE public.hotels SET usage_count = usage_count + 1 WHERE id = p_catalog_id;
    -- a photo is kept only on the agency's own private hotel, never a shared one
    IF v_photo IS NOT NULL THEN
      UPDATE public.hotels
         SET photos = array_append(photos, v_photo)
       WHERE id = p_catalog_id AND NOT verified AND agency_id = v_agency
         AND NOT (photos @> ARRAY[v_photo]);
    END IF;
  ELSIF p_name IS NOT NULL AND trim(p_name) <> '' AND v_agency IS NOT NULL THEN
    INSERT INTO public.hotels
      (name, city, country, stars, default_meal, source, verified, agency_id, created_by, photos, usage_count)
    VALUES (
      trim(p_name), COALESCE(trim(p_city), ''), COALESCE(trim(p_country), ''),
      COALESCE(p_stars, 5), COALESCE(p_meal, 'AI'),
      'agency', false, v_agency, v_agency,
      CASE WHEN v_photo IS NOT NULL THEN ARRAY[v_photo] ELSE '{}'::TEXT[] END,
      1
    )
    ON CONFLICT (normalized_name, lower(city)) DO UPDATE
      SET usage_count = public.hotels.usage_count + 1,
          -- a photo goes only onto this agency's own private hotel, never a shared one
          photos = CASE
                     WHEN NOT public.hotels.verified
                      AND public.hotels.agency_id = v_agency
                      AND v_photo IS NOT NULL
                      AND NOT (public.hotels.photos @> ARRAY[v_photo])
                     THEN array_append(public.hotels.photos, v_photo)
                     ELSE public.hotels.photos
                   END;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.track_hotel_usage(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.track_hotel_usage(TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, UUID, TEXT) TO authenticated, service_role;

-- Check: photos only for private hotels; no shared hotel holds an uploaded photo
SELECT 'MARK ' || json_build_object(
  'private_only', pg_get_functiondef('public.track_hotel_usage(text,text,text,text,integer,text,uuid,text)'::regprocedure) LIKE '%NOT verified AND agency_id = v_agency%',
  'shared_uploaded_photos', (SELECT count(*) FROM public.hotels h, unnest(h.photos) p
                              WHERE h.verified AND p LIKE '%/storage/v1/object/public/hotel-images/%')
)::text;
