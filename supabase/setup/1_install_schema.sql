-- ════════════════════════════════════════════════════════════════════════
--  TourFlow — FULL INSTALL for a NEW Supabase project (run once, top to bottom)
--  Order: base schema → v10 → v13…v23 → hotel catalog seed.
--  Generated from supabase-schema.sql + migrations; do not edit by hand.
-- ════════════════════════════════════════════════════════════════════════

-- ============================================================
--  TourFlow – Supabase SQL Schema
--  Run this in: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- Needed for gen_random_bytes()
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Main offers table ─────────────────────────────────────────────────────────
CREATE TABLE public.offers (
  -- Short URL-safe hex ID (12 chars, e.g. "a3f9c1b2e4d8")
  id               TEXT        PRIMARY KEY DEFAULT encode(gen_random_bytes(6), 'hex'),

  -- Auth: links to the authenticated agency (nullable for legacy/anon offers)
  agency_id        UUID        REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Branding (all optional – defaults to neutral "Səyahət Təklifi" in UI)
  agency_name      TEXT,
  agency_logo      TEXT,
  manager_name     TEXT,

  -- Contact (required)
  manager_whatsapp TEXT        NOT NULL,

  -- Trip details (required)
  client_name      TEXT        NOT NULL,
  destination      TEXT        NOT NULL,
  date_range       TEXT        NOT NULL DEFAULT '',
  nights           INTEGER     NOT NULL DEFAULT 0,
  passengers       TEXT        NOT NULL DEFAULT '',

  -- JSON arrays
  includes         JSONB       NOT NULL DEFAULT '[]'::jsonb,
  hotels           JSONB       NOT NULL DEFAULT '[]'::jsonb,

  -- Analytics
  views_count      INTEGER     NOT NULL DEFAULT 0,
  selected_hotel   TEXT,
  status           TEXT        NOT NULL DEFAULT 'pending',

  -- Timestamps
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at       TIMESTAMPTZ          DEFAULT (NOW() + INTERVAL '90 days')
);

-- ── Agency profiles table ─────────────────────────────────────────────────────
-- One row per authenticated agency (linked to auth.users)
CREATE TABLE public.agency_profiles (
  id           UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  agency_name  TEXT,
  agency_logo  TEXT,
  whatsapp     TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Row Level Security – offers ───────────────────────────────────────────────
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;

-- Read access: see V14 at the end of this file ("Agency reads own and team
-- offers"). The public offer page loads offers with the service key, so no
-- public SELECT policy is needed.

-- Authenticated users can INSERT their own offers (agency_id must match JWT uid)
CREATE POLICY "Auth users insert own offers"
  ON public.offers
  FOR INSERT
  TO authenticated
  WITH CHECK (agency_id = auth.uid());

-- Authenticated users can SELECT their own offers (in addition to public read)
-- (public read policy already covers this, kept for clarity)

-- ── Row Level Security – agency_profiles ──────────────────────────────────────
ALTER TABLE public.agency_profiles ENABLE ROW LEVEL SECURITY;

-- Users can read and write their own profile only
CREATE POLICY "Users manage own profile"
  ON public.agency_profiles
  FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ── Helper RPC: atomic view counter increment ─────────────────────────────────
CREATE OR REPLACE FUNCTION increment_views(offer_id TEXT)
RETURNS void
LANGUAGE SQL
SECURITY DEFINER
AS $$
  UPDATE public.offers
  SET views_count = views_count + 1
  WHERE id = offer_id;
$$;

-- ── Helper RPC: set selected hotel when customer clicks WhatsApp ───────────────
CREATE OR REPLACE FUNCTION select_offer_hotel(p_offer_id TEXT, p_hotel_name TEXT)
RETURNS void
LANGUAGE SQL
SECURITY DEFINER
AS $$
  UPDATE public.offers
  SET selected_hotel = p_hotel_name,
      status         = 'selected'
  WHERE id = p_offer_id;
$$;

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX offers_created_at_idx ON public.offers (created_at DESC);
CREATE INDEX offers_agency_id_idx  ON public.offers (agency_id);

-- ============================================================
--  MIGRATION – Run this if you already created the table
--  (skip if running from scratch)
-- ============================================================

-- Column migrations (uncomment if table already existed before these columns)
-- ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
-- ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS views_count INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS selected_hotel TEXT;
-- ALTER TABLE public.offers ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';
-- ALTER TABLE public.offers ALTER COLUMN date_range SET DEFAULT '';

-- ── RLS + Function migrations (run these if DB already existed) ───────────────
-- CREATE POLICY "Auth users insert own offers" ON public.offers FOR INSERT TO authenticated WITH CHECK (agency_id = auth.uid());
--
-- CREATE OR REPLACE FUNCTION select_offer_hotel(p_offer_id TEXT, p_hotel_name TEXT)
-- RETURNS void LANGUAGE SQL SECURITY DEFINER AS $$
--   UPDATE public.offers SET selected_hotel = p_hotel_name, status = 'selected' WHERE id = p_offer_id;
-- $$;

-- ============================================================
--  V2 MIGRATION – Customer responses, delete, notifications
--  Run this block if you already have the v1 table
-- ============================================================

-- New columns
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS customer_response TEXT         DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS last_viewed_at    TIMESTAMPTZ  DEFAULT NULL;

-- DELETE policy: agencies can delete their own offers
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'offers' AND policyname = 'Users delete own offers'
  ) THEN
    CREATE POLICY "Users delete own offers"
      ON public.offers FOR DELETE TO authenticated
      USING (agency_id = auth.uid());
  END IF;
END $$;

-- Update increment_views to also track last_viewed_at
CREATE OR REPLACE FUNCTION increment_views(offer_id TEXT)
RETURNS void LANGUAGE SQL SECURITY DEFINER AS $$
  UPDATE public.offers
  SET views_count    = views_count + 1,
      last_viewed_at = NOW()
  WHERE id = offer_id;
$$;

-- Customer feedback response (no auth needed — called from public offer page)
CREATE OR REPLACE FUNCTION set_customer_response(p_offer_id TEXT, p_response TEXT)
RETURNS void LANGUAGE SQL SECURITY DEFINER AS $$
  UPDATE public.offers
  SET customer_response = p_response
  WHERE id = p_offer_id;
$$;

-- ============================================================
--  V3 MIGRATION – Alternative Offers, Templates, Team, Customer Notes
--  Run this in Supabase SQL Editor (safe to run on existing tables)
-- ============================================================

-- ── 1. New columns on offers ───────────────────────────────────────────────────
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS parent_offer_id    TEXT         REFERENCES public.offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_by         UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_favorites JSONB        NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS customer_note      TEXT         DEFAULT NULL;

-- ── 2. UPDATE policy for offers (needed to set parent_offer_id/created_by) ────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'offers' AND policyname = 'Users update own offers'
  ) THEN
    CREATE POLICY "Users update own offers"
      ON public.offers FOR UPDATE TO authenticated
      USING (agency_id = auth.uid())
      WITH CHECK (agency_id = auth.uid());
  END IF;
END $$;

-- ── 3. Offer templates table ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.offer_templates (
  id          TEXT        PRIMARY KEY DEFAULT encode(gen_random_bytes(6), 'hex'),
  agency_id   UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name        TEXT        NOT NULL,
  destination TEXT        NOT NULL DEFAULT '',
  nights      INTEGER     NOT NULL DEFAULT 7,
  includes    JSONB       NOT NULL DEFAULT '[]'::jsonb,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.offer_templates ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'offer_templates' AND policyname = 'Users manage own templates'
  ) THEN
    CREATE POLICY "Users manage own templates"
      ON public.offer_templates FOR ALL
      USING (agency_id = auth.uid())
      WITH CHECK (agency_id = auth.uid());
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.offer_templates TO authenticated;

-- ── 4. Agency members table ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.agency_members (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_user_id  UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  invited_email   TEXT        NOT NULL,
  display_name    TEXT,
  role            TEXT        NOT NULL DEFAULT 'agent' CHECK (role IN ('owner', 'agent')),
  status          TEXT        NOT NULL DEFAULT 'invited' CHECK (status IN ('active', 'invited')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.agency_members ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agency_members' AND policyname = 'Owner manages team'
  ) THEN
    CREATE POLICY "Owner manages team"
      ON public.agency_members FOR ALL
      USING (owner_id = auth.uid())
      WITH CHECK (owner_id = auth.uid());
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agency_members' AND policyname = 'Members read own membership'
  ) THEN
    CREATE POLICY "Members read own membership"
      ON public.agency_members FOR SELECT
      USING (member_user_id = auth.uid());
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_members TO authenticated;

-- ── 5. Customer-facing SECURITY DEFINER functions ─────────────────────────────

CREATE OR REPLACE FUNCTION set_customer_favorites(p_offer_id TEXT, p_favorites JSONB)
RETURNS void LANGUAGE SQL SECURITY DEFINER AS $$
  UPDATE public.offers
  SET customer_favorites = p_favorites
  WHERE id = p_offer_id;
$$;

CREATE OR REPLACE FUNCTION set_customer_note(p_offer_id TEXT, p_note TEXT)
RETURNS void LANGUAGE SQL SECURITY DEFINER AS $$
  UPDATE public.offers
  SET customer_note = p_note
  WHERE id = p_offer_id;
$$;

GRANT EXECUTE ON FUNCTION set_customer_favorites(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION set_customer_note(TEXT, TEXT)       TO anon, authenticated;

-- ── 6. Additional GRANTs (run if not done in previous migrations) ─────────────
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON public.offers TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON public.offers TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_profiles TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION increment_views(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION select_offer_hotel(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION set_customer_response(TEXT, TEXT) TO anon, authenticated;

-- ============================================================
--  V4 MIGRATION – Plan / Subscription / Gating
--  Run this in Supabase SQL Editor (all safe with IF NOT EXISTS)
-- ============================================================

-- ── 1. Plan & subscription columns on agency_profiles ─────────────────────────
ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS plan_tier            TEXT NOT NULL DEFAULT 'growth'
    CHECK (plan_tier IN ('starter', 'growth', 'pro', 'enterprise')),
  ADD COLUMN IF NOT EXISTS subscription_status  TEXT NOT NULL DEFAULT 'trialing'
    CHECK (subscription_status IN ('trialing', 'active', 'past_due', 'canceled')),
  ADD COLUMN IF NOT EXISTS trial_ends_at        TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '14 days'),
  ADD COLUMN IF NOT EXISTS monthly_offers_used  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_reset_at     TIMESTAMPTZ DEFAULT (DATE_TRUNC('month', NOW()) + INTERVAL '1 month');

-- ── 2. Auto-create agency_profile on new user signup ─────────────────────────
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.agency_profiles (
    id, plan_tier, subscription_status, trial_ends_at, monthly_offers_used, monthly_reset_at
  ) VALUES (
    NEW.id,
    'growth',
    'trialing',
    NOW() + INTERVAL '14 days',
    0,
    DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Drop existing trigger if present, then re-create
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ── 3. Backfill missing profiles for existing users ──────────────────────────
INSERT INTO public.agency_profiles (
  id, plan_tier, subscription_status, trial_ends_at, monthly_offers_used, monthly_reset_at
)
SELECT
  id,
  'growth',
  'trialing',
  NOW() + INTERVAL '14 days',
  0,
  DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
FROM auth.users
ON CONFLICT (id) DO NOTHING;

-- ── 4. Atomic offer-limit check + increment ────────────────────────────────────
-- Returns: { "allowed": true } or { "allowed": false, "used": N, "limit": 50 }
-- Automatically resets the monthly counter when the reset date has passed.
CREATE OR REPLACE FUNCTION check_offer_limit(p_agency_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_profile         RECORD;
  v_effective_plan  TEXT;
BEGIN
  SELECT plan_tier, subscription_status, trial_ends_at,
         monthly_offers_used, monthly_reset_at
  INTO   v_profile
  FROM   public.agency_profiles
  WHERE  id = p_agency_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', true); -- no profile yet → allow
  END IF;

  -- Effective plan resolution
  v_effective_plan := v_profile.plan_tier;
  IF v_profile.subscription_status = 'trialing' THEN
    IF v_profile.trial_ends_at IS NULL OR v_profile.trial_ends_at <= NOW() THEN
      v_effective_plan := 'starter';           -- trial expired
    END IF;
  ELSIF v_profile.subscription_status = 'canceled' THEN
    v_effective_plan := 'starter';
  END IF;

  -- Only starter has a monthly cap
  IF v_effective_plan != 'starter' THEN
    RETURN jsonb_build_object('allowed', true);
  END IF;

  -- Reset monthly counter if reset date has passed
  IF v_profile.monthly_reset_at IS NULL OR v_profile.monthly_reset_at <= NOW() THEN
    UPDATE public.agency_profiles
    SET    monthly_offers_used = 0,
           monthly_reset_at   = DATE_TRUNC('month', NOW()) + INTERVAL '1 month'
    WHERE  id = p_agency_id
    RETURNING monthly_offers_used INTO v_profile.monthly_offers_used;
  END IF;

  IF v_profile.monthly_offers_used >= 50 THEN
    RETURN jsonb_build_object('allowed', false,
                              'used',  v_profile.monthly_offers_used,
                              'limit', 50);
  END IF;

  -- Increment and allow
  UPDATE public.agency_profiles
  SET    monthly_offers_used = monthly_offers_used + 1
  WHERE  id = p_agency_id;

  RETURN jsonb_build_object('allowed', true,
                             'used',  v_profile.monthly_offers_used + 1,
                             'limit', 50);
END;
$$;

GRANT EXECUTE ON FUNCTION check_offer_limit(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION handle_new_user()         TO service_role;

-- ============================================================
--  V5 MIGRATION – Manager name on agency_profiles
--  Run this in Supabase SQL Editor (safe with IF NOT EXISTS)
-- ============================================================

ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS manager_name TEXT DEFAULT NULL;

-- ============================================================
--  V6 MIGRATION – CRM: clients, activities, reminders
--  Run this in Supabase SQL Editor (all safe with IF NOT EXISTS)
-- ============================================================

-- ── 1. clients ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.clients (
  id                     TEXT        PRIMARY KEY DEFAULT encode(gen_random_bytes(6), 'hex'),
  agency_owner_id        UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_manager_id    UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name              TEXT        NOT NULL,
  phone                  TEXT        NOT NULL DEFAULT '',
  email                  TEXT,
  birthday               DATE,
  notes                  TEXT,
  tags                   TEXT[]      NOT NULL DEFAULT '{}',
  budget_min             NUMERIC,
  budget_max             NUMERIC,
  currency               TEXT        NOT NULL DEFAULT 'AZN',
  travelers              JSONB       NOT NULL DEFAULT '{"adults":2,"children":0,"child_ages":[]}'::jsonb,
  preferred_destinations TEXT[]      NOT NULL DEFAULT '{}',
  preferred_stars        INTEGER,
  preferred_meal         TEXT,
  source                 TEXT        NOT NULL DEFAULT 'whatsapp'
                           CHECK (source IN ('whatsapp','instagram','referral','walk-in','other')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

-- Agency owner can do everything with their clients
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='clients' AND policyname='Owner manages agency clients') THEN
    CREATE POLICY "Owner manages agency clients" ON public.clients
      FOR ALL USING (agency_owner_id = auth.uid()) WITH CHECK (agency_owner_id = auth.uid());
  END IF;
END $$;

-- Assigned manager can SELECT their clients
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='clients' AND policyname='Manager reads assigned clients') THEN
    CREATE POLICY "Manager reads assigned clients" ON public.clients
      FOR SELECT USING (assigned_manager_id = auth.uid());
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated, service_role;

-- ── 2. offers.client_id FK ────────────────────────────────────────────────────
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS client_id TEXT REFERENCES public.clients(id) ON DELETE SET NULL;

-- ── 3. client_activities ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.client_activities (
  id         TEXT        PRIMARY KEY DEFAULT encode(gen_random_bytes(6), 'hex'),
  client_id  TEXT        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  type       TEXT        NOT NULL
               CHECK (type IN ('offer_sent','viewed','responded','selected','note','call','paid','trip_done')),
  payload    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.client_activities ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='client_activities' AND policyname='Agency manages client activities') THEN
    CREATE POLICY "Agency manages client activities" ON public.client_activities
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM public.clients c
          WHERE c.id = client_id
            AND (c.agency_owner_id = auth.uid() OR c.assigned_manager_id = auth.uid())
        )
      );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_activities TO authenticated, service_role;

-- ── 4. reminders ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.reminders (
  id         TEXT        PRIMARY KEY DEFAULT encode(gen_random_bytes(6), 'hex'),
  client_id  TEXT        NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  manager_id UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  due_at     TIMESTAMPTZ NOT NULL,
  kind       TEXT        NOT NULL DEFAULT 'manual',
  text       TEXT        NOT NULL,
  done_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='reminders' AND policyname='Agency manages reminders') THEN
    CREATE POLICY "Agency manages reminders" ON public.reminders
      FOR ALL USING (
        manager_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM public.clients c
          WHERE c.id = client_id AND c.agency_owner_id = auth.uid()
        )
      );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reminders TO authenticated, service_role;

-- ── 5. Indexes ────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS clients_agency_owner_idx    ON public.clients (agency_owner_id);
CREATE INDEX IF NOT EXISTS clients_manager_idx         ON public.clients (assigned_manager_id);
CREATE INDEX IF NOT EXISTS activities_client_idx       ON public.client_activities (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS reminders_manager_due_idx   ON public.reminders (manager_id, due_at) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS reminders_client_idx        ON public.reminders (client_id);
CREATE INDEX IF NOT EXISTS offers_client_id_idx        ON public.offers (client_id);

-- ── 6. Backfill helper (call manually: SELECT backfill_clients_from_offers();) ─
CREATE OR REPLACE FUNCTION backfill_clients_from_offers()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_count INTEGER := 0;
  v_row   RECORD;
  v_cid   TEXT;
BEGIN
  FOR v_row IN
    SELECT DISTINCT ON (agency_id, COALESCE(client_phone, client_name))
      id, agency_id, client_name, client_phone
    FROM public.offers
    WHERE agency_id IS NOT NULL
      AND client_id IS NULL
    ORDER BY agency_id, COALESCE(client_phone, client_name), created_at
  LOOP
    -- Insert client (ignore conflicts on duplicate name+agency)
    INSERT INTO public.clients (agency_owner_id, full_name, phone)
    VALUES (v_row.agency_id, v_row.client_name, COALESCE(v_row.client_phone, ''))
    RETURNING id INTO v_cid;

    -- Link all matching offers for this agency+phone or name
    UPDATE public.offers
    SET client_id = v_cid
    WHERE agency_id = v_row.agency_id
      AND COALESCE(client_phone, client_name) = COALESCE(v_row.client_phone, v_row.client_name)
      AND client_id IS NULL;

    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION backfill_clients_from_offers() TO service_role;

-- ============================================================
--  V7 MIGRATION – Hotel Catalog with fuzzy search
--  Run this in Supabase SQL Editor (all safe with IF NOT EXISTS)
-- ============================================================

-- ── 0. Enable pg_trgm ────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ── 1. is_admin flag on agency_profiles ──────────────────────────────────────
ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

-- ── 2. hotels table ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.hotels (
  id              TEXT        PRIMARY KEY DEFAULT encode(gen_random_bytes(6), 'hex'),
  name            TEXT        NOT NULL,
  normalized_name TEXT        GENERATED ALWAYS AS (
    lower(translate(name, 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu'))
  ) STORED,
  city            TEXT        NOT NULL DEFAULT '',
  country         TEXT        NOT NULL DEFAULT '',
  stars           INTEGER     NOT NULL DEFAULT 5 CHECK (stars BETWEEN 1 AND 5),
  description_az  TEXT,
  default_meal    TEXT        NOT NULL DEFAULT 'AI',
  photos          TEXT[]      NOT NULL DEFAULT '{}',
  lat             NUMERIC,
  lng             NUMERIC,
  source          TEXT        NOT NULL DEFAULT 'agency'
                    CHECK (source IN ('seed','agency','admin')),
  verified        BOOLEAN     NOT NULL DEFAULT false,
  usage_count     INTEGER     NOT NULL DEFAULT 0,
  created_by      UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  agency_id       UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.hotels ENABLE ROW LEVEL SECURITY;

-- RLS: authenticated can read verified hotels + their own agency hotels
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='hotels' AND policyname='Read hotels') THEN
    CREATE POLICY "Read hotels" ON public.hotels
      FOR SELECT USING (
        auth.uid() IS NOT NULL AND (
          verified = true OR agency_id = auth.uid() OR created_by = auth.uid()
        )
      );
  END IF;
END $$;

-- RLS: authenticated can insert
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='hotels' AND policyname='Insert hotel') THEN
    CREATE POLICY "Insert hotel" ON public.hotels
      FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
  END IF;
END $$;

-- RLS: admins can update
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='hotels' AND policyname='Admin update hotel') THEN
    CREATE POLICY "Admin update hotel" ON public.hotels
      FOR UPDATE USING (
        EXISTS (SELECT 1 FROM public.agency_profiles WHERE id = auth.uid() AND is_admin = true)
      );
  END IF;
END $$;

-- RLS: admins can delete
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='hotels' AND policyname='Admin delete hotel') THEN
    CREATE POLICY "Admin delete hotel" ON public.hotels
      FOR DELETE USING (
        EXISTS (SELECT 1 FROM public.agency_profiles WHERE id = auth.uid() AND is_admin = true)
      );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.hotels TO authenticated, service_role;

-- ── 3. Indexes ────────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS hotels_name_city_uniq
  ON public.hotels (normalized_name, lower(city));

CREATE INDEX IF NOT EXISTS hotels_trgm_idx
  ON public.hotels USING GIN (normalized_name gin_trgm_ops);

-- ── 4. Fuzzy search RPC ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION search_hotels_v7(query_text TEXT, result_limit INTEGER DEFAULT 8)
RETURNS TABLE (
  id TEXT, name TEXT, city TEXT, country TEXT, stars INTEGER,
  default_meal TEXT, description_az TEXT, photos TEXT[],
  verified BOOLEAN, usage_count INTEGER
)
SECURITY INVOKER LANGUAGE plpgsql AS $$
DECLARE
  norm_q TEXT;
BEGIN
  norm_q := lower(translate(query_text, 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu'));
  RETURN QUERY
  SELECT h.id, h.name, h.city, h.country, h.stars,
         h.default_meal, h.description_az, h.photos,
         h.verified, h.usage_count
  FROM public.hotels h
  WHERE (h.verified = true OR h.agency_id = auth.uid() OR h.created_by = auth.uid())
    AND length(trim(norm_q)) >= 2
    AND (h.normalized_name % norm_q OR h.normalized_name ILIKE '%' || norm_q || '%')
  ORDER BY similarity(h.normalized_name, norm_q) DESC, h.usage_count DESC
  LIMIT result_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION search_hotels_v7(TEXT, INTEGER) TO authenticated;

-- ── 5. track_hotel_usage — SECURITY DEFINER (bypasses RLS for increment/insert) ─
CREATE OR REPLACE FUNCTION track_hotel_usage(
  p_catalog_id  TEXT    DEFAULT NULL,
  p_name        TEXT    DEFAULT NULL,
  p_city        TEXT    DEFAULT NULL,
  p_country     TEXT    DEFAULT NULL,
  p_stars       INTEGER DEFAULT 5,
  p_meal        TEXT    DEFAULT 'AI',
  p_agency_id   UUID    DEFAULT NULL,
  p_photo_url   TEXT    DEFAULT NULL
) RETURNS VOID SECURITY DEFINER LANGUAGE plpgsql AS $$
BEGIN
  IF p_catalog_id IS NOT NULL THEN
    UPDATE public.hotels SET usage_count = usage_count + 1 WHERE id = p_catalog_id;
    IF p_photo_url IS NOT NULL AND p_photo_url <> '' THEN
      UPDATE public.hotels
        SET photos = array_append(photos, p_photo_url)
        WHERE id = p_catalog_id AND NOT (photos @> ARRAY[p_photo_url]);
    END IF;
  ELSIF p_name IS NOT NULL AND trim(p_name) <> '' AND p_agency_id IS NOT NULL THEN
    INSERT INTO public.hotels (name, city, country, stars, default_meal, source, verified, agency_id, created_by, photos)
    VALUES (
      trim(p_name), COALESCE(trim(p_city),''), COALESCE(trim(p_country),''),
      COALESCE(p_stars,5), COALESCE(p_meal,'AI'),
      'agency', false, p_agency_id, p_agency_id,
      CASE WHEN p_photo_url IS NOT NULL AND p_photo_url <> ''
           THEN ARRAY[p_photo_url] ELSE '{}'::TEXT[] END
    )
    ON CONFLICT (normalized_name, lower(city)) DO UPDATE
      SET usage_count = public.hotels.usage_count + 1;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION track_hotel_usage(TEXT,TEXT,TEXT,TEXT,INTEGER,TEXT,UUID,TEXT) TO authenticated;

-- ============================================================
--  V8 MIGRATION – Bug fixes and verifiability
--  Run AFTER V7 migration.  All statements are idempotent.
-- ============================================================

-- ── 1. Add missing client_phone column to offers ─────────────────────────────
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS client_phone TEXT;

-- ── 2. cron_runs table for verifiability ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cron_runs (
  id            BIGSERIAL   PRIMARY KEY,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at   TIMESTAMPTZ,
  created_count INTEGER     NOT NULL DEFAULT 0,
  sent_count    INTEGER     NOT NULL DEFAULT 0,
  agency_filter TEXT,
  error         TEXT
);

GRANT SELECT, INSERT, UPDATE ON public.cron_runs TO service_role;

-- ── 3. Fix track_hotel_usage — new agency hotels start at usage_count=1 ──────
CREATE OR REPLACE FUNCTION track_hotel_usage(
  p_catalog_id  TEXT    DEFAULT NULL,
  p_name        TEXT    DEFAULT NULL,
  p_city        TEXT    DEFAULT NULL,
  p_country     TEXT    DEFAULT NULL,
  p_stars       INTEGER DEFAULT 5,
  p_meal        TEXT    DEFAULT 'AI',
  p_agency_id   UUID    DEFAULT NULL,
  p_photo_url   TEXT    DEFAULT NULL
) RETURNS VOID SECURITY DEFINER LANGUAGE plpgsql AS $$
BEGIN
  IF p_catalog_id IS NOT NULL THEN
    UPDATE public.hotels SET usage_count = usage_count + 1 WHERE id = p_catalog_id;
    IF p_photo_url IS NOT NULL AND p_photo_url <> '' THEN
      UPDATE public.hotels
        SET photos = array_append(photos, p_photo_url)
        WHERE id = p_catalog_id AND NOT (photos @> ARRAY[p_photo_url]);
    END IF;
  ELSIF p_name IS NOT NULL AND trim(p_name) <> '' AND p_agency_id IS NOT NULL THEN
    INSERT INTO public.hotels
      (name, city, country, stars, default_meal, source, verified, agency_id, created_by, photos, usage_count)
    VALUES (
      trim(p_name), COALESCE(trim(p_city),''), COALESCE(trim(p_country),''),
      COALESCE(p_stars,5), COALESCE(p_meal,'AI'),
      'agency', false, p_agency_id, p_agency_id,
      CASE WHEN p_photo_url IS NOT NULL AND p_photo_url <> ''
           THEN ARRAY[p_photo_url] ELSE '{}'::TEXT[] END,
      1
    )
    ON CONFLICT (normalized_name, lower(city)) DO UPDATE
      SET usage_count = public.hotels.usage_count + 1;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION track_hotel_usage(TEXT,TEXT,TEXT,TEXT,INTEGER,TEXT,UUID,TEXT) TO authenticated;

-- ── 4. Backfill clients from existing offers ──────────────────────────────────
SELECT backfill_clients_from_offers();

-- ── 5. Create offer_sent activities for newly backfilled offers ───────────────
INSERT INTO public.client_activities (client_id, type, payload)
SELECT
  o.client_id,
  'offer_sent',
  jsonb_build_object('offer_id', o.id, 'destination', o.destination, 'backfilled', true)
FROM public.offers o
WHERE o.client_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.client_activities ca
    WHERE ca.client_id = o.client_id
      AND ca.type = 'offer_sent'
      AND (ca.payload->>'offer_id') = o.id::text
  );

-- ============================================================
--  V9 MIGRATION – Telegram Integration
--  Run AFTER V8 migration.  All statements are idempotent.
-- ============================================================

-- ── 1. Add telegram_chat_id column to agency_profiles ────────────────────────
ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS telegram_chat_id BIGINT;

-- ── 2. telegram_connect_tokens — one-time 15-min link tokens ─────────────────
CREATE TABLE IF NOT EXISTS public.telegram_connect_tokens (
  token       TEXT        PRIMARY KEY,
  agency_id   UUID        NOT NULL REFERENCES public.agency_profiles(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 minutes')
);

GRANT SELECT, INSERT, DELETE ON public.telegram_connect_tokens TO service_role;

CREATE INDEX IF NOT EXISTS idx_telegram_tokens_agency
  ON public.telegram_connect_tokens (agency_id);

CREATE INDEX IF NOT EXISTS idx_telegram_tokens_expires
  ON public.telegram_connect_tokens (expires_at);

-- ── V12: storage bucket for uploaded images ──────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'hotel-images',
  'hotel-images',
  true,
  5242880,                                            -- 5 MB, same as the API limit
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;


-- ═══ v10 ═══
-- ============================================================
--  V10 MIGRATION – Hotel/CRM/Notification Improvements
--  Run AFTER V9 migration. All statements are idempotent.
-- ============================================================

-- ── 1. Phone normalization SQL function ──────────────────────────────────────
CREATE OR REPLACE FUNCTION normalize_phone_az(p TEXT)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE digits TEXT;
BEGIN
  IF p IS NULL OR trim(p) = '' THEN RETURN ''; END IF;
  digits := regexp_replace(p, '[^0-9]', '', 'g');
  IF length(digits) = 12 AND left(digits, 3) = '994' THEN
    RETURN '+' || digits;
  END IF;
  IF length(digits) = 10 AND left(digits, 1) = '0' THEN
    RETURN '+994' || right(digits, 9);
  END IF;
  IF length(digits) = 9 THEN
    RETURN '+994' || digits;
  END IF;
  RETURN trim(p);
END;
$$;

-- ── 2. Add aliases and chain columns to hotels ───────────────────────────────
ALTER TABLE public.hotels
  ADD COLUMN IF NOT EXISTS aliases TEXT[]  NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS chain   TEXT;

-- ── 3. Hotel search V10 — ranks: exact name > alias > chain > fuzzy ──────────
CREATE OR REPLACE FUNCTION search_hotels_v10(
  query_text   TEXT,
  result_limit INTEGER DEFAULT 8
)
RETURNS TABLE (
  id TEXT, name TEXT, city TEXT, country TEXT, stars INTEGER,
  default_meal TEXT, description_az TEXT, photos TEXT[],
  verified BOOLEAN, usage_count INTEGER, chain TEXT, aliases TEXT[]
)
SECURITY INVOKER LANGUAGE plpgsql AS $$
DECLARE norm_q TEXT;
BEGIN
  norm_q := lower(translate(query_text, 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu'));
  RETURN QUERY
  WITH scored AS (
    SELECT
      h.id, h.name, h.city, h.country, h.stars,
      h.default_meal, h.description_az, h.photos,
      h.verified, h.usage_count, h.chain, h.aliases,
      CASE
        WHEN h.normalized_name = norm_q THEN 4
        WHEN h.normalized_name % norm_q OR h.normalized_name ILIKE '%' || norm_q || '%' THEN 3
        WHEN EXISTS (
          SELECT 1 FROM unnest(h.aliases) AS a
          WHERE lower(translate(a, 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) % norm_q
             OR lower(translate(a, 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) ILIKE '%' || norm_q || '%'
        ) THEN 2
        WHEN lower(translate(COALESCE(h.chain, ''), 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) ILIKE '%' || norm_q || '%'
          OR lower(translate(COALESCE(h.chain, ''), 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) % norm_q THEN 1
        ELSE 0
      END AS rank_score,
      similarity(h.normalized_name, norm_q) AS sim_score
    FROM public.hotels h
    WHERE (h.verified = true OR h.agency_id = auth.uid() OR h.created_by = auth.uid())
      AND length(trim(norm_q)) >= 2
      AND (
        h.normalized_name % norm_q
        OR h.normalized_name ILIKE '%' || norm_q || '%'
        OR EXISTS (
          SELECT 1 FROM unnest(h.aliases) AS a
          WHERE lower(translate(a, 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) % norm_q
             OR lower(translate(a, 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) ILIKE '%' || norm_q || '%'
        )
        OR lower(translate(COALESCE(h.chain, ''), 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) ILIKE '%' || norm_q || '%'
        OR lower(translate(COALESCE(h.chain, ''), 'əƏıİşŞçÇğĞöÖüÜ', 'eeiissccggoouu')) % norm_q
      )
  )
  SELECT s.id, s.name, s.city, s.country, s.stars,
         s.default_meal, s.description_az, s.photos,
         s.verified, s.usage_count, s.chain, s.aliases
  FROM scored s
  ORDER BY s.rank_score DESC, s.sim_score DESC, s.usage_count DESC
  LIMIT result_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION search_hotels_v10(TEXT, INTEGER) TO authenticated;

-- ── 4. Add do_not_contact flag to clients ────────────────────────────────────
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS do_not_contact BOOLEAN NOT NULL DEFAULT false;

-- ── 5. Add normalized_phone generated column to clients ──────────────────────
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS normalized_phone TEXT
  GENERATED ALWAYS AS (normalize_phone_az(phone)) STORED;

-- ── 6. Find duplicate clients (run SELECT to inspect before merging) ──────────
-- To view duplicates before migration, run:
--   SELECT agency_owner_id, normalized_phone, COUNT(*), array_agg(id ORDER BY created_at)
--   FROM clients
--   WHERE normalized_phone IS NOT NULL AND normalized_phone != ''
--   GROUP BY agency_owner_id, normalized_phone
--   HAVING COUNT(*) > 1;

-- ── 7. Merge duplicate clients (keep oldest, move related records) ────────────
DO $$
DECLARE
  r       RECORD;
  keep_id TEXT;
  dup_ids TEXT[];
BEGIN
  FOR r IN
    SELECT agency_owner_id, normalized_phone,
           array_agg(id ORDER BY created_at) AS ids
    FROM public.clients
    WHERE normalized_phone IS NOT NULL AND normalized_phone != ''
    GROUP BY agency_owner_id, normalized_phone
    HAVING COUNT(*) > 1
  LOOP
    keep_id := r.ids[1];
    dup_ids := r.ids[2:array_length(r.ids, 1)];

    UPDATE public.offers          SET client_id = keep_id WHERE client_id = ANY(dup_ids);
    UPDATE public.client_activities SET client_id = keep_id WHERE client_id = ANY(dup_ids);
    UPDATE public.reminders       SET client_id = keep_id WHERE client_id = ANY(dup_ids);
    DELETE FROM public.clients    WHERE id = ANY(dup_ids);

    RAISE NOTICE 'Merged % duplicate(s) into client %', array_length(dup_ids, 1), keep_id;
  END LOOP;
END;
$$;

-- ── 8. Unique index on (agency_owner_id, normalized_phone) ───────────────────
CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_agency_phone
  ON public.clients (agency_owner_id, normalized_phone)
  WHERE normalized_phone IS NOT NULL AND normalized_phone != '';

-- ── 9. Add dedupe_key to reminders (prevents duplicate active reminders) ──────
ALTER TABLE public.reminders
  ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

-- Partial unique index: one active reminder per manager+dedupe_key
CREATE UNIQUE INDEX IF NOT EXISTS idx_reminders_active_dedupe
  ON public.reminders (manager_id, dedupe_key)
  WHERE done_at IS NULL AND dedupe_key IS NOT NULL;

-- ── 10. Backfill dedupe_key for existing auto-created reminders ───────────────
-- (kind already contains the entity ID, e.g. "offer_no_view:abc123")
UPDATE public.reminders
SET dedupe_key = kind
WHERE kind != 'manual' AND dedupe_key IS NULL;

-- ── 11. notification_settings column on agency_profiles ──────────────────────
ALTER TABLE public.agency_profiles
  ADD COLUMN IF NOT EXISTS notification_settings JSONB NOT NULL DEFAULT
    '{"quietStart":22,"quietEnd":9,"highEnabled":true,"normalEnabled":true,"lowEnabled":true}'::jsonb;

-- ── 12. notification_log table (rate-limiting repeat notifications) ───────────
CREATE TABLE IF NOT EXISTS public.notification_log (
  id            BIGSERIAL   PRIMARY KEY,
  manager_id    UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  offer_id      TEXT,
  kind          TEXT        NOT NULL,
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  pending_count INTEGER     NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_log_dedup
  ON public.notification_log (manager_id, COALESCE(offer_id, ''), kind);

CREATE INDEX IF NOT EXISTS idx_notif_log_lookup
  ON public.notification_log (manager_id, kind, sent_at);

GRANT SELECT, INSERT, UPDATE ON public.notification_log TO service_role;

-- ═══ v13 … v19 ═══
-- ── V13: protect plan / billing / admin fields ────────────────────────────────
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
    ELSE
      NEW.plan_tier           := OLD.plan_tier;
      NEW.subscription_status := OLD.subscription_status;
      NEW.trial_ends_at       := OLD.trial_ends_at;
      NEW.monthly_offers_used := OLD.monthly_offers_used;
      NEW.monthly_reset_at    := OLD.monthly_reset_at;
      NEW.is_admin            := OLD.is_admin;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_agency_profile_fields ON public.agency_profiles;
CREATE TRIGGER protect_agency_profile_fields
  BEFORE INSERT OR UPDATE ON public.agency_profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_agency_profile_fields();

-- ── V14: offers readable only by their agency (no public read) ───────────────
DROP POLICY IF EXISTS "Public read offers" ON public.offers;

DROP POLICY IF EXISTS "Agency reads own and team offers" ON public.offers;
CREATE POLICY "Agency reads own and team offers"
  ON public.offers
  FOR SELECT
  TO authenticated
  USING (
    agency_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.agency_members m
      WHERE m.owner_id       = auth.uid()
        AND m.member_user_id = offers.agency_id
        AND m.status         = 'active'
    )
  );

-- Anonymous visitors get no direct table access at all
REVOKE SELECT ON public.offers FROM anon;

-- ── V15: drop any extra SELECT policies on offers ─────────────────────────────
DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename  = 'offers'
      AND cmd        = 'SELECT'
      AND policyname <> 'Agency reads own and team offers'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.offers', p.policyname);
    RAISE NOTICE 'Dropped policy: %', p.policyname;
  END LOOP;
END $$;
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
-- ============================================================
--  V17 – 4-digit PIN for the owner panel (Rəhbər paneli)
--  Only the server (service key) reads or writes this table:
--  RLS is on and there are no policies, so users and managers
--  can neither see the hash nor change it from the browser.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.owner_pins (
  owner_id     UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash     TEXT        NOT NULL,          -- scrypt: salt:hash (hex)
  failed       INTEGER     NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  version      INTEGER     NOT NULL DEFAULT 1, -- bumped on change → old unlocks stop working
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.owner_pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_pins FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_pins TO service_role;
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
-- ============================================================
--  V19 – Documents: contract, payment receipt, voucher, visa checklist
--  agency_legal : the agency's legal details + contract template (one row per agency)
--  documents    : every generated document (fields typed before generating)
--  Reads for the owner and their team; all writes go through the server (service key).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.agency_legal (
  owner_id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  legal_name        TEXT,
  voen              TEXT,
  address           TEXT,
  license_no        TEXT,
  bank_details      TEXT,
  director_name     TEXT,
  phone             TEXT,
  email             TEXT,
  stamp_url         TEXT,
  contract_template TEXT,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.documents (
  id          TEXT PRIMARY KEY DEFAULT encode(gen_random_bytes(8), 'hex'),
  offer_id    TEXT NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  agency_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,  -- the agency owner
  type        TEXT NOT NULL CHECK (type IN ('contract', 'receipt', 'voucher', 'visa')),
  version     INTEGER NOT NULL DEFAULT 1,
  fields      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS documents_offer_idx ON public.documents (offer_id, type, version DESC);

ALTER TABLE public.agency_legal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents    ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agency_legal, public.documents FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_legal, public.documents TO service_role;
GRANT SELECT ON public.agency_legal, public.documents TO authenticated;

DROP POLICY IF EXISTS "Agency reads legal details" ON public.agency_legal;
CREATE POLICY "Agency reads legal details" ON public.agency_legal
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.agency_members m
                WHERE m.owner_id = agency_legal.owner_id AND m.member_user_id = auth.uid() AND m.status = 'active')
  );

DROP POLICY IF EXISTS "Agency reads documents" ON public.documents;
CREATE POLICY "Agency reads documents" ON public.documents
  FOR SELECT TO authenticated
  USING (
    agency_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.agency_members m
                WHERE m.owner_id = documents.agency_id AND m.member_user_id = auth.uid() AND m.status = 'active')
  );

-- history entry type for generated documents
ALTER TABLE public.client_activities DROP CONSTRAINT IF EXISTS client_activities_type_check;
ALTER TABLE public.client_activities ADD CONSTRAINT client_activities_type_check
  CHECK (type IN ('offer_sent','viewed','responded','selected','note','call','paid','trip_done','document'));


-- ═══ v20 ═══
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


-- ═══ v21 ═══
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
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_members, public.offer_templates TO service_role;


-- ═══ v23 ═══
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
