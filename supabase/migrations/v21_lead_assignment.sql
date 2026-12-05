-- ============================================================
--  V21 – Owner assigns leads to managers; client source may be unknown
--
--  * clients.source: optional (NULL = "Bilinmir", left out of the channel
--    analytics) and a new value 'call' (Zəng edib)
--  * clients.assigned_at / is_new_assignment / interest: a lead the owner
--    hands to a manager shows as "Yeni" for that manager until they open it
--    or send an offer
--  * managers may edit the cards assigned to them, but only the owner can
--    move a card to someone else (trigger), and only to their own team
--  * assign_new_client(): the owner adds a lead and names its manager
-- ============================================================

-- ── 1. Source: optional, plus 'call' ──────────────────────────────────────────
ALTER TABLE public.clients ALTER COLUMN source DROP NOT NULL;
ALTER TABLE public.clients ALTER COLUMN source DROP DEFAULT;
ALTER TABLE public.clients DROP CONSTRAINT IF EXISTS clients_source_check;
ALTER TABLE public.clients ADD CONSTRAINT clients_source_check
  CHECK (source IS NULL OR source IN ('whatsapp','instagram','call','referral','walk-in','other'));

-- ── 2. Assignment columns ─────────────────────────────────────────────────────
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS assigned_at       TIMESTAMPTZ;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS is_new_assignment BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS interest          TEXT;   -- "Antalya, 2 böyük 1 uşaq"

ALTER TABLE public.client_activities DROP CONSTRAINT IF EXISTS client_activities_type_check;
ALTER TABLE public.client_activities ADD CONSTRAINT client_activities_type_check
  CHECK (type IN ('offer_sent','viewed','responded','selected','note','call','paid','trip_done','document','assigned'));

-- ── 3. Managers edit their own cards ──────────────────────────────────────────
DROP POLICY IF EXISTS "Manager updates assigned clients" ON public.clients;
CREATE POLICY "Manager updates assigned clients" ON public.clients
  FOR UPDATE TO authenticated
  USING (assigned_manager_id = auth.uid())
  WITH CHECK (assigned_manager_id = auth.uid());

-- ── 4. Who may move a card, and the "Yeni" flag ───────────────────────────────
-- SECURITY INVOKER on purpose: current_user must be the caller's role
-- ('authenticated' for API calls, the function owner inside our own
-- SECURITY DEFINER functions such as save_agency_client).
CREATE OR REPLACE FUNCTION public.protect_client_assignment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Direct API calls (role 'authenticated') from anyone but the owner cannot
  -- change the agency or the assignment; they may only clear the "Yeni" flag.
  IF current_user = 'authenticated' AND auth.uid() IS DISTINCT FROM OLD.agency_owner_id THEN
    NEW.agency_owner_id     := OLD.agency_owner_id;
    NEW.assigned_manager_id := OLD.assigned_manager_id;
    NEW.assigned_at         := OLD.assigned_at;
    NEW.is_new_assignment   := OLD.is_new_assignment AND NEW.is_new_assignment;
    RETURN NEW;
  END IF;

  IF NEW.assigned_manager_id IS DISTINCT FROM OLD.assigned_manager_id THEN
    -- Only the owner or one of the owner's active managers
    IF NEW.assigned_manager_id IS NOT NULL
       AND NEW.assigned_manager_id <> NEW.agency_owner_id
       AND NOT EXISTS (SELECT 1 FROM public.agency_members m
                        WHERE m.owner_id = NEW.agency_owner_id
                          AND m.member_user_id = NEW.assigned_manager_id
                          AND m.status = 'active') THEN
      RAISE EXCEPTION 'manager is not in this agency' USING ERRCODE = '42501';
    END IF;
    NEW.assigned_at       := NOW();
    -- "Yeni" when someone else handed it over (not when a manager takes it themselves)
    NEW.is_new_assignment := NEW.assigned_manager_id IS NOT NULL
                             AND NEW.assigned_manager_id <> NEW.agency_owner_id
                             AND NEW.assigned_manager_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_client_assignment ON public.clients;
CREATE TRIGGER protect_client_assignment
  BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.protect_client_assignment();

-- ── 5. save_agency_client: unknown source allowed; assigned_at on new cards ──
CREATE OR REPLACE FUNCTION public.save_agency_client(
  p_full_name text, p_phone text, p_travelers jsonb, p_source text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_agency   uuid;
  v_is_owner boolean;
  v_norm     text;
  v_id       text;
  v_found    jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF COALESCE(btrim(p_full_name), '') = '' THEN
    RAISE EXCEPTION 'name required' USING ERRCODE = '22023';
  END IF;
  v_agency   := public.agency_of(v_uid);
  v_is_owner := (v_agency = v_uid);
  v_norm     := public.normalize_phone_az(COALESCE(p_phone, ''));

  IF COALESCE(v_norm, '') <> '' THEN
    PERFORM pg_advisory_xact_lock(hashtext(v_agency::text || ':' || v_norm));
    SELECT id INTO v_id FROM public.clients
     WHERE agency_owner_id = v_agency AND normalized_phone = v_norm;
    IF v_id IS NOT NULL THEN
      IF NOT v_is_owner THEN
        UPDATE public.clients SET assigned_manager_id = v_uid
         WHERE id = v_id AND assigned_manager_id IS NULL;
      END IF;
      v_found := public.find_agency_client(p_phone);
      RETURN v_found || jsonb_build_object('existed', true);
    END IF;
  END IF;

  INSERT INTO public.clients (agency_owner_id, assigned_manager_id, assigned_at, full_name, phone, travelers, source)
  VALUES (
    v_agency,
    CASE WHEN v_is_owner THEN NULL ELSE v_uid END,
    CASE WHEN v_is_owner THEN NULL ELSE NOW() END,
    btrim(p_full_name),
    COALESCE(NULLIF(v_norm, ''), btrim(COALESCE(p_phone, ''))),
    COALESCE(p_travelers, '{"adults":2,"children":0,"child_ages":[]}'::jsonb),
    CASE WHEN p_source IN ('whatsapp','instagram','call','referral','walk-in','other') THEN p_source ELSE NULL END
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'id', v_id, 'full_name', btrim(p_full_name),
    'assigned_to', CASE WHEN v_is_owner THEN NULL ELSE v_uid END,
    'can_open', true, 'existed', false);
END;
$$;

-- ── 6. The owner adds a lead and assigns it ──────────────────────────────────
--    One card per phone: if the number exists nothing is created and the
--    existing card comes back (existed = true) so the owner can open or
--    reassign it instead.
CREATE OR REPLACE FUNCTION public.assign_new_client(
  p_full_name text, p_phone text, p_interest text, p_source text,
  p_manager uuid, p_note text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_norm text;
  v_id   text;
  v_found jsonb;
BEGIN
  IF v_uid IS NULL OR public.agency_of(v_uid) <> v_uid THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_full_name), '') = '' THEN
    RAISE EXCEPTION 'name required' USING ERRCODE = '22023';
  END IF;
  v_norm := public.normalize_phone_az(COALESCE(p_phone, ''));
  IF COALESCE(v_norm, '') = '' THEN
    RAISE EXCEPTION 'phone required' USING ERRCODE = '22023';
  END IF;
  IF p_manager IS NULL OR (p_manager <> v_uid AND NOT EXISTS (
       SELECT 1 FROM public.agency_members m
        WHERE m.owner_id = v_uid AND m.member_user_id = p_manager AND m.status = 'active')) THEN
    RAISE EXCEPTION 'manager is not in this agency' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text || ':' || v_norm));
  SELECT id INTO v_id FROM public.clients WHERE agency_owner_id = v_uid AND normalized_phone = v_norm;
  IF v_id IS NOT NULL THEN
    v_found := public.find_agency_client(p_phone);
    RETURN v_found || jsonb_build_object('existed', true);
  END IF;

  INSERT INTO public.clients (
    agency_owner_id, assigned_manager_id, assigned_at, is_new_assignment,
    full_name, phone, source, interest, notes
  ) VALUES (
    v_uid, p_manager, NOW(), p_manager <> v_uid,
    btrim(p_full_name), v_norm,
    CASE WHEN p_source IN ('whatsapp','instagram','call','referral','walk-in','other') THEN p_source ELSE NULL END,
    NULLIF(btrim(COALESCE(p_interest, '')), ''),
    NULLIF(btrim(COALESCE(p_note, '')), '')
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id, 'full_name', btrim(p_full_name), 'existed', false);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.assign_new_client(text, text, text, text, uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.assign_new_client(text, text, text, text, uuid, text) TO authenticated;
