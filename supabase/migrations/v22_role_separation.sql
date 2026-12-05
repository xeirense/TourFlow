-- ============================================================
--  V22 – Role separation, part 2
--
--  * clients.assigned_by: who handed the card to its manager
--  * index for "this manager's (new) clients"
--  * the duplicate notice names the owner (not just "Rəhbər")
--  * documents: a manager reads only documents of their own offers
--  * offers: the owner may edit / delete the team's offers
--  Idempotent: safe to run more than once.
-- ============================================================

-- ── 1. Who assigned the card ──────────────────────────────────────────────────
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_clients_assigned_manager
  ON public.clients (agency_owner_id, assigned_manager_id, is_new_assignment);

-- New cards: whoever put a manager on the card (the owner assigning, or the
-- manager adding their own client) is recorded.
CREATE OR REPLACE FUNCTION public.set_client_assigned_by()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.assigned_manager_id IS NOT NULL AND NEW.assigned_by IS NULL THEN
    NEW.assigned_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS set_client_assigned_by ON public.clients;
CREATE TRIGGER set_client_assigned_by
  BEFORE INSERT ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.set_client_assigned_by();

-- Updates: same rules as V21, plus assigned_by on every change of manager.
CREATE OR REPLACE FUNCTION public.protect_client_assignment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Direct API calls (role 'authenticated') from anyone but the owner cannot
  -- change the agency or the assignment; they may only clear the "Yeni" flag.
  IF current_user = 'authenticated' AND auth.uid() IS DISTINCT FROM OLD.agency_owner_id THEN
    NEW.agency_owner_id     := OLD.agency_owner_id;
    NEW.assigned_manager_id := OLD.assigned_manager_id;
    NEW.assigned_at         := OLD.assigned_at;
    NEW.assigned_by         := OLD.assigned_by;
    NEW.is_new_assignment   := OLD.is_new_assignment AND NEW.is_new_assignment;
    RETURN NEW;
  END IF;

  IF NEW.assigned_manager_id IS DISTINCT FROM OLD.assigned_manager_id THEN
    IF NEW.assigned_manager_id IS NOT NULL
       AND NEW.assigned_manager_id <> NEW.agency_owner_id
       AND NOT EXISTS (SELECT 1 FROM public.agency_members m
                        WHERE m.owner_id = NEW.agency_owner_id
                          AND m.member_user_id = NEW.assigned_manager_id
                          AND m.status = 'active') THEN
      RAISE EXCEPTION 'manager is not in this agency' USING ERRCODE = '42501';
    END IF;
    NEW.assigned_at       := NOW();
    NEW.assigned_by       := COALESCE(auth.uid(), NEW.assigned_by);
    NEW.is_new_assignment := NEW.assigned_manager_id IS NOT NULL
                             AND NEW.assigned_manager_id <> NEW.agency_owner_id
                             AND NEW.assigned_manager_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

-- ── 2. Duplicate notice: the owner's name instead of a bare "Rəhbər" ─────────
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
                       WHEN c.assigned_manager_id = v_agency THEN
                         COALESCE((SELECT NULLIF(btrim(p.manager_name), '') || ' (rəhbər)'
                                     FROM public.agency_profiles p WHERE p.id = v_agency), 'Rəhbər')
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

-- ── 3. Documents: the owner reads all, a manager only their own offers' ──────
DROP POLICY IF EXISTS "Agency reads documents" ON public.documents;
CREATE POLICY "Agency reads documents" ON public.documents
  FOR SELECT TO authenticated
  USING (
    agency_id = auth.uid()
    OR created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.offers o
                WHERE o.id = documents.offer_id AND o.agency_id = auth.uid())
  );

-- ── 4. Offers: the owner may edit and delete the team's offers ──────────────
DROP POLICY IF EXISTS "Owner updates team offers" ON public.offers;
CREATE POLICY "Owner updates team offers" ON public.offers
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.agency_members m
                  WHERE m.owner_id = auth.uid() AND m.member_user_id = offers.agency_id AND m.status = 'active'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.agency_members m
                  WHERE m.owner_id = auth.uid() AND m.member_user_id = offers.agency_id AND m.status = 'active'));

DROP POLICY IF EXISTS "Owner deletes team offers" ON public.offers;
CREATE POLICY "Owner deletes team offers" ON public.offers
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.agency_members m
                  WHERE m.owner_id = auth.uid() AND m.member_user_id = offers.agency_id AND m.status = 'active'));

-- ── 5. The server (service key) must be able to read the team ────────────────
-- Without this the server could not see who is a manager, and treated every
-- signed-in user as an owner.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_members, public.offer_templates TO service_role;
