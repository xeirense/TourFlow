-- ============================================================
--  V23 – Backend audit fixes
--
--  1. Plan limits in the database (mirror of lib/planConfig.ts PLANS;
--     tests/plan-sql.test.ts fails if the two ever differ)
--  2. Team: only an owner adds managers, seat limit enforced on insert and
--     on acceptance, invitations expire after 14 days (resend restarts it),
--     a person already working in an agency can't join a second one
--  3. Monthly offer quota: atomic reserve / release (no race between managers)
--  4. Reminders: notified_at, so a due reminder is e-mailed once, not daily
--  Idempotent: safe to run more than once.
-- ============================================================

-- ── 1. Plan limits ───────────────────────────────────────────────────────────
-- Effective tier: an expired trial or a canceled subscription works as Starter.
CREATE OR REPLACE FUNCTION public.effective_plan_tier(p_owner uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
           WHEN p.id IS NULL THEN 'starter'
           WHEN p.plan_tier NOT IN ('starter', 'growth', 'pro', 'enterprise') THEN 'starter'
           WHEN p.subscription_status = 'trialing'
                AND (p.trial_ends_at IS NULL OR p.trial_ends_at <= NOW()) THEN 'starter'
           WHEN p.subscription_status IN ('trialing', 'active', 'past_due') THEN p.plan_tier
           ELSE 'starter'
         END
    FROM (SELECT 1) one
    LEFT JOIN public.agency_profiles p ON p.id = p_owner;
$$;

-- Seats including the owner; NULL = unlimited.  (PLANS[*].limits.memberLimit)
CREATE OR REPLACE FUNCTION public.agency_member_limit(p_owner uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE public.effective_plan_tier(p_owner)
           WHEN 'starter'    THEN 2
           WHEN 'growth'     THEN 5
           WHEN 'pro'        THEN 12
           WHEN 'enterprise' THEN NULL
           ELSE 2
         END;
$$;
REVOKE EXECUTE ON FUNCTION public.effective_plan_tier(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.agency_member_limit(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.effective_plan_tier(uuid) TO authenticated, service_role;
GRANT  EXECUTE ON FUNCTION public.agency_member_limit(uuid) TO authenticated, service_role;

-- ── 2. Team ──────────────────────────────────────────────────────────────────
ALTER TABLE public.agency_members
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ;
UPDATE public.agency_members SET invited_at = created_at WHERE invited_at IS NULL;
ALTER TABLE public.agency_members ALTER COLUMN invited_at SET DEFAULT NOW();

CREATE OR REPLACE FUNCTION public.guard_agency_member()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_limit integer; v_count integer;
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      -- A manager can't build a "team" of their own
      IF EXISTS (SELECT 1 FROM public.agency_members m
                  WHERE m.member_user_id = auth.uid() AND m.status = 'active') THEN
        RAISE EXCEPTION 'only the agency owner can add managers' USING ERRCODE = '42501';
      END IF;
      NEW.member_user_id := NULL;          -- only the invited person can link an account
      NEW.status         := 'invited';
      NEW.invited_email  := lower(trim(NEW.invited_email));
      NEW.invited_at     := NOW();
      -- Seat limit (owner included; invited rows hold a seat)
      PERFORM pg_advisory_xact_lock(hashtext('agency_seats:' || NEW.owner_id::text));
      v_limit := public.agency_member_limit(NEW.owner_id);
      IF v_limit IS NOT NULL THEN
        SELECT count(*) INTO v_count FROM public.agency_members WHERE owner_id = NEW.owner_id;
        IF v_count + 1 >= v_limit THEN
          RAISE EXCEPTION 'member limit reached' USING ERRCODE = 'P0001', HINT = 'member_limit';
        END IF;
      END IF;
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

-- The signed-in user joins the team that invited their (confirmed) e-mail.
-- Refused when: the invitation is older than 14 days, the person already works
-- in an agency (as a manager, or as an owner with a team of their own), or the
-- agency has no free seat left (e.g. after a downgrade).
CREATE OR REPLACE FUNCTION public.accept_team_invite()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text; v_row record; v_limit integer; v_active integer;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  SELECT lower(email) INTO v_email FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN NULL; END IF;

  IF EXISTS (SELECT 1 FROM public.agency_members WHERE member_user_id = auth.uid() AND status = 'active') THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.agency_members WHERE owner_id = auth.uid()) THEN
    RETURN NULL;
  END IF;

  SELECT id, owner_id INTO v_row
    FROM public.agency_members
   WHERE lower(invited_email) = v_email
     AND member_user_id IS NULL
     AND owner_id <> auth.uid()
     AND COALESCE(invited_at, created_at) > NOW() - INTERVAL '14 days'
   ORDER BY created_at
   LIMIT 1
   FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('agency_seats:' || v_row.owner_id::text));
  v_limit := public.agency_member_limit(v_row.owner_id);
  IF v_limit IS NOT NULL THEN
    SELECT count(*) INTO v_active FROM public.agency_members
     WHERE owner_id = v_row.owner_id AND status = 'active';
    IF v_active + 1 >= v_limit THEN RETURN NULL; END IF;
  END IF;

  UPDATE public.agency_members
     SET member_user_id = auth.uid(), status = 'active'
   WHERE id = v_row.id;
  RETURN v_row.owner_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.accept_team_invite() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.accept_team_invite() TO authenticated;

-- ── 3. Monthly offer quota ───────────────────────────────────────────────────
-- Reserve one offer for the agency if it is under p_limit this month. The
-- monthly counter restarts when monthly_reset_at has passed. One UPDATE, so
-- two managers sending at the same moment can't both take the last offer.
CREATE OR REPLACE FUNCTION public.consume_offer_quota(p_agency_id uuid, p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_used integer;
BEGIN
  UPDATE public.agency_profiles
     SET monthly_offers_used = CASE WHEN monthly_reset_at IS NULL OR monthly_reset_at <= NOW()
                                    THEN 1 ELSE monthly_offers_used + 1 END,
         monthly_reset_at    = CASE WHEN monthly_reset_at IS NULL OR monthly_reset_at <= NOW()
                                    THEN DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
                                    ELSE monthly_reset_at END
   WHERE id = p_agency_id
     AND (monthly_reset_at IS NULL OR monthly_reset_at <= NOW() OR monthly_offers_used < p_limit)
  RETURNING monthly_offers_used INTO v_used;

  IF FOUND THEN
    RETURN jsonb_build_object('allowed', true, 'used', v_used, 'limit', p_limit);
  END IF;
  SELECT monthly_offers_used INTO v_used FROM public.agency_profiles WHERE id = p_agency_id;
  RETURN jsonb_build_object('allowed', false, 'used', COALESCE(v_used, 0), 'limit', p_limit);
END;
$$;

-- Give the reserved offer back when creating it failed
CREATE OR REPLACE FUNCTION public.release_offer_quota(p_agency_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.agency_profiles
     SET monthly_offers_used = GREATEST(0, monthly_offers_used - 1)
   WHERE id = p_agency_id;
$$;

REVOKE EXECUTE ON FUNCTION public.consume_offer_quota(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_offer_quota(uuid)          FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.consume_offer_quota(uuid, integer) TO service_role;
GRANT  EXECUTE ON FUNCTION public.release_offer_quota(uuid)          TO service_role;

-- ── 4. Reminders: e-mail each due reminder once ──────────────────────────────
ALTER TABLE public.reminders
  ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ;
-- Reminders already due were e-mailed by earlier runs — don't send them again
UPDATE public.reminders SET notified_at = NOW()
 WHERE notified_at IS NULL AND due_at <= NOW();
CREATE INDEX IF NOT EXISTS idx_reminders_due_unnotified
  ON public.reminders (due_at) WHERE done_at IS NULL AND notified_at IS NULL;
