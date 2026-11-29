-- ============================================================
--  V18 – Security hardening (audit 29.11.2026)
--  1. create_offer: only for your own agency (was callable for any agency id)
--  2. Internal functions no longer callable from the browser
--  3. SECURITY DEFINER functions get a fixed search_path
--  4. Team membership: owners can no longer attach an arbitrary account;
--     an invited manager joins through accept_team_invite() (e-mail must match)
--  5. Reminders: a reminder can only be created for a client you can access
-- ============================================================

-- 1 ── create_offer ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_offer(
  p_agency_id uuid, p_agency_name text, p_agency_logo text, p_manager_name text,
  p_manager_whatsapp text, p_client_name text, p_destination text, p_date_range text,
  p_nights integer, p_passengers text, p_includes jsonb, p_hotels jsonb
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id TEXT;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_agency_id THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.offers (
    agency_id, agency_name, agency_logo, manager_name, manager_whatsapp,
    client_name, destination, date_range, nights, passengers, includes, hotels
  ) VALUES (
    p_agency_id, p_agency_name, p_agency_logo, p_manager_name, p_manager_whatsapp,
    p_client_name, p_destination, p_date_range, p_nights, p_passengers, p_includes, p_hotels
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_offer(uuid, text, text, text, text, text, text, text, integer, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.create_offer(uuid, text, text, text, text, text, text, text, integer, text, jsonb, jsonb) TO authenticated, service_role;

-- 2 ── internal functions ─────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.backfill_clients_from_offers()   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_offer_limit(uuid)          FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user()                FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_agency_profile_fields()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.track_hotel_usage(text, text, text, text, integer, text, uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.track_hotel_usage(text, text, text, text, integer, text, uuid, text) TO authenticated, service_role;
-- customer-facing calls now go through the server with the service key
REVOKE EXECUTE ON FUNCTION public.increment_views(text)                FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.select_offer_hotel(text, text)       FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_customer_response(text, text)    FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.increment_views(text)                TO service_role;
GRANT  EXECUTE ON FUNCTION public.select_offer_hotel(text, text)       TO service_role;
GRANT  EXECUTE ON FUNCTION public.set_customer_response(text, text)    TO service_role;

-- 3 ── fixed search_path ──────────────────────────────────────────────────────
ALTER FUNCTION public.backfill_clients_from_offers()                    SET search_path = public;
ALTER FUNCTION public.check_offer_limit(uuid)                           SET search_path = public;
ALTER FUNCTION public.increment_views(text)                             SET search_path = public;
ALTER FUNCTION public.select_offer_hotel(text, text)                    SET search_path = public;
ALTER FUNCTION public.set_customer_favorites(text, jsonb)               SET search_path = public;
ALTER FUNCTION public.set_customer_note(text, text)                     SET search_path = public;
ALTER FUNCTION public.set_customer_response(text, text)                 SET search_path = public;
ALTER FUNCTION public.track_hotel_usage(text, text, text, text, integer, text, uuid, text) SET search_path = public;

-- 4 ── team membership ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.guard_agency_member()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.member_user_id := NULL;          -- only the invited person can link an account
      NEW.status         := 'invited';
      NEW.invited_email  := lower(trim(NEW.invited_email));
    ELSE
      NEW.member_user_id := OLD.member_user_id;
      NEW.status         := OLD.status;
      NEW.owner_id       := OLD.owner_id;
      NEW.invited_email  := OLD.invited_email;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_agency_member ON public.agency_members;
CREATE TRIGGER guard_agency_member BEFORE INSERT OR UPDATE ON public.agency_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_agency_member();

-- the signed-in user joins the team that invited their e-mail
CREATE OR REPLACE FUNCTION public.accept_team_invite()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text; v_owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN NULL; END IF;
  UPDATE public.agency_members
     SET member_user_id = auth.uid(), status = 'active'
   WHERE id = (SELECT id FROM public.agency_members
                WHERE lower(invited_email) = v_email AND member_user_id IS NULL AND owner_id <> auth.uid()
                ORDER BY created_at LIMIT 1)
  RETURNING owner_id INTO v_owner;
  RETURN v_owner;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.accept_team_invite() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.accept_team_invite() TO authenticated;

-- 5 ── reminders ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Agency manages reminders" ON public.reminders;
CREATE POLICY "Agency manages reminders" ON public.reminders
  FOR ALL TO authenticated
  USING (
    manager_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.clients c WHERE c.id = reminders.client_id AND c.agency_owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.clients c
             WHERE c.id = reminders.client_id
               AND (c.agency_owner_id = auth.uid() OR c.assigned_manager_id = auth.uid()))
  );

-- 6 ── customer-only functions: server (service key) only ─────────────────────
REVOKE EXECUTE ON FUNCTION public.increment_views(text)              FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.select_offer_hotel(text, text)     FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.set_customer_response(text, text)  FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.set_customer_favorites(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_customer_note(text, text)       FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.set_customer_favorites(text, jsonb) TO service_role;
GRANT  EXECUTE ON FUNCTION public.set_customer_note(text, text)       TO service_role;
