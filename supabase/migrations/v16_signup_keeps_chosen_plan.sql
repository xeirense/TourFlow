-- ============================================================
--  V16 – Sign-up keeps the plan the agency chose
--  The register page sends the chosen plan (starter / growth / pro) in the
--  user's sign-up data. Every new agency starts a 14-day trial of that plan.
--  Anything else (missing, enterprise, typos) falls back to Growth.
-- ============================================================

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  chosen TEXT := lower(coalesce(NEW.raw_user_meta_data->>'plan_tier', ''));
BEGIN
  IF chosen NOT IN ('starter', 'growth', 'pro') THEN
    chosen := 'growth';
  END IF;

  INSERT INTO public.agency_profiles (
    id, plan_tier, subscription_status, trial_ends_at, monthly_offers_used, monthly_reset_at,
    agency_name, whatsapp
  ) VALUES (
    NEW.id,
    chosen,
    'trialing',
    NOW() + INTERVAL '14 days',
    0,
    DATE_TRUNC('month', NOW()) + INTERVAL '1 month',
    nullif(trim(NEW.raw_user_meta_data->>'agency_name'), ''),
    nullif(trim(NEW.raw_user_meta_data->>'whatsapp'), '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
