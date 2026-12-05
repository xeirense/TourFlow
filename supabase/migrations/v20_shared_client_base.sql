-- ============================================================
--  V20 – One shared client base per agency, one client per phone number
--
--  Before: a client a manager added was saved under the manager's own id,
--  so the owner never saw it, could not hand it to someone else, and the
--  same phone could exist twice (once per manager).
--
--  Now:
--    * every client belongs to the agency (agency_owner_id = the owner),
--      whoever added it; the manager who added it is its assigned manager;
--    * idx_clients_agency_phone (agency_owner_id, normalized_phone) is
--      therefore unique across the whole agency: one card per number;
--    * managers add and look up clients through two functions that work on
--      the agency's base, because RLS lets a manager read only their own.
-- ============================================================

-- ── 1. The agency a user works for: the owner's id (or their own) ─────────────
CREATE OR REPLACE FUNCTION public.agency_of(p_user uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT m.owner_id FROM public.agency_members m
      WHERE m.member_user_id = p_user AND m.status = 'active'
      ORDER BY m.created_at LIMIT 1),
    p_user);
$$;
REVOKE EXECUTE ON FUNCTION public.agency_of(uuid) FROM PUBLIC, anon, authenticated;

-- ── 2. Move clients that managers saved under their own id to the agency ─────
--    A number that already exists in the agency keeps the older card; offers,
--    activities and reminders of the newer card move to it.
DO $$
DECLARE
  r       RECORD;
  keep_id TEXT;
BEGIN
  FOR r IN
    SELECT c.id, c.normalized_phone, m.owner_id
    FROM public.clients c
    JOIN public.agency_members m
      ON m.member_user_id = c.agency_owner_id AND m.status = 'active'
    ORDER BY c.created_at
  LOOP
    keep_id := NULL;
    IF COALESCE(r.normalized_phone, '') <> '' THEN
      SELECT id INTO keep_id FROM public.clients
       WHERE agency_owner_id = r.owner_id AND normalized_phone = r.normalized_phone;
    END IF;

    IF keep_id IS NOT NULL THEN
      UPDATE public.offers            SET client_id = keep_id WHERE client_id = r.id;
      UPDATE public.client_activities SET client_id = keep_id WHERE client_id = r.id;
      UPDATE public.reminders         SET client_id = keep_id WHERE client_id = r.id;
      DELETE FROM public.clients WHERE id = r.id;
    ELSE
      UPDATE public.clients
         SET assigned_manager_id = COALESCE(assigned_manager_id, agency_owner_id),
             agency_owner_id     = r.owner_id
       WHERE id = r.id;
    END IF;
  END LOOP;
END;
$$;

-- ── 3. Look up a phone in the agency's base ───────────────────────────────────
--    Returns the card's name, who it is assigned to and whether the caller may
--    open it (owner, or the assigned manager). Nothing else leaves the base.
CREATE OR REPLACE FUNCTION public.find_agency_client(p_phone text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_agency uuid;
  v_norm   text;
  c        RECORD;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  v_agency := public.agency_of(v_uid);
  v_norm   := public.normalize_phone_az(COALESCE(p_phone, ''));
  IF COALESCE(v_norm, '') = '' THEN RETURN NULL; END IF;

  SELECT id, full_name, assigned_manager_id INTO c
    FROM public.clients
   WHERE agency_owner_id = v_agency AND normalized_phone = v_norm;
  IF NOT FOUND THEN RETURN NULL; END IF;

  RETURN jsonb_build_object(
    'id',            c.id,
    'full_name',     c.full_name,
    'assigned_to',   c.assigned_manager_id,
    'assigned_name', CASE
                       WHEN c.assigned_manager_id IS NULL THEN NULL
                       WHEN c.assigned_manager_id = v_agency THEN 'Rəhbər'
                       ELSE (SELECT COALESCE(NULLIF(m.display_name, ''), m.invited_email)
                               FROM public.agency_members m
                              WHERE m.owner_id = v_agency AND m.member_user_id = c.assigned_manager_id
                              LIMIT 1)
                     END,
    'can_open',      (v_uid = v_agency OR c.assigned_manager_id = v_uid)
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.find_agency_client(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.find_agency_client(text) TO authenticated;

-- ── 4. Add a client to the agency's base (or return the existing card) ────────
--    * the card always belongs to the agency;
--    * a manager's new card is assigned to that manager;
--    * if the number is already in the base, no second card is made: the
--      existing one is returned (existed = true). A card nobody is assigned to
--      goes to the manager who is now working with this client.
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
    -- Serialise adds of the same number within the agency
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

  INSERT INTO public.clients (agency_owner_id, assigned_manager_id, full_name, phone, travelers, source)
  VALUES (
    v_agency,
    CASE WHEN v_is_owner THEN NULL ELSE v_uid END,
    btrim(p_full_name),
    COALESCE(NULLIF(v_norm, ''), btrim(COALESCE(p_phone, ''))),
    COALESCE(p_travelers, '{"adults":2,"children":0,"child_ages":[]}'::jsonb),
    CASE WHEN p_source IN ('whatsapp','instagram','referral','walk-in','other') THEN p_source ELSE 'whatsapp' END
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'id', v_id, 'full_name', btrim(p_full_name),
    'assigned_to', CASE WHEN v_is_owner THEN NULL ELSE v_uid END,
    'can_open', true, 'existed', false);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.save_agency_client(text, text, jsonb, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.save_agency_client(text, text, jsonb, text) TO authenticated;
