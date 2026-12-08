-- ─────────────────────────────────────────────────────────────────────────────
--  V26 — access only during the free trial or a paid month
--
--  An agency may use TourFlow while:
--    • its 14-day trial is running (subscription_status = 'trialing'), or
--    • it has paid: subscription_status = 'active' and paid_until is in the future.
--  The platform admin (is_admin) always has access. Payments are confirmed by
--  hand in /admin/agencies (no bank yet); each confirmation moves paid_until
--  one month forward, so the agency pays on the same day every month.
--  Managers follow their owner's agency. Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.agency_profiles ADD COLUMN IF NOT EXISTS paid_until timestamptz;

-- Payment log, written only by server code (service key) from the admin page
CREATE TABLE IF NOT EXISTS public.agency_payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id   uuid NOT NULL REFERENCES public.agency_profiles(id) ON DELETE CASCADE,
  plan_tier   text NOT NULL,
  months      integer NOT NULL CHECK (months BETWEEN 1 AND 12),
  amount      numeric(10,2) NOT NULL CHECK (amount >= 0),
  paid_until  timestamptz NOT NULL,
  note        text,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.agency_payments ENABLE ROW LEVEL SECURITY;  -- no policies: service key only
-- This project does not grant new tables to API roles automatically
REVOKE ALL ON public.agency_payments FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_payments TO service_role;
CREATE INDEX IF NOT EXISTS agency_payments_agency_idx ON public.agency_payments (agency_id, created_at DESC);

-- Signed-in users can never change their own billing fields
CREATE OR REPLACE FUNCTION public.protect_agency_profile_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.plan_tier           := 'growth';
      NEW.subscription_status := 'trialing';
      NEW.trial_ends_at       := NOW() + INTERVAL '14 days';
      NEW.monthly_offers_used := 0;
      NEW.monthly_reset_at    := DATE_TRUNC('month', NOW()) + INTERVAL '1 month';
      NEW.is_admin            := false;
      NEW.paid_until          := NULL;
    ELSE
      NEW.plan_tier           := OLD.plan_tier;
      NEW.subscription_status := OLD.subscription_status;
      NEW.trial_ends_at       := OLD.trial_ends_at;
      NEW.monthly_offers_used := OLD.monthly_offers_used;
      NEW.monthly_reset_at    := OLD.monthly_reset_at;
      NEW.is_admin            := OLD.is_admin;
      NEW.paid_until          := OLD.paid_until;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Does this user's agency have access right now?
CREATE OR REPLACE FUNCTION public.agency_access_for(p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH ag AS (
    SELECT coalesce(
      (SELECT m.owner_id FROM public.agency_members m
        WHERE m.member_user_id = p_user AND m.status = 'active'
        ORDER BY m.created_at LIMIT 1),
      p_user) AS id
  )
  SELECT coalesce((
    SELECT coalesce(p.is_admin, false)
        OR (p.subscription_status = 'trialing' AND p.trial_ends_at > now())
        OR (p.subscription_status = 'active'   AND p.paid_until    > now())
      FROM public.agency_profiles p, ag
     WHERE p.id = ag.id
  ), false)
  -- the platform admin's own account always works, even as someone's manager
  OR coalesce((SELECT is_admin FROM public.agency_profiles WHERE id = p_user), false);
$$;
REVOKE EXECUTE ON FUNCTION public.agency_access_for(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_agency_access()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT auth.uid() IS NOT NULL AND public.agency_access_for(auth.uid()); $$;
REVOKE EXECUTE ON FUNCTION public.my_agency_access() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_agency_access() TO authenticated;

-- Check: paid_until column, payments table, two functions
SELECT 'MARK ' || string_agg(x, ', ') FROM (
  SELECT 'paid_until' AS x FROM information_schema.columns WHERE table_name = 'agency_profiles' AND column_name = 'paid_until'
  UNION ALL SELECT 'agency_payments' FROM information_schema.tables WHERE table_name = 'agency_payments'
  UNION ALL SELECT proname::text FROM pg_proc WHERE proname IN ('agency_access_for', 'my_agency_access')
) t;
