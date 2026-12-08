-- ─────────────────────────────────────────────────────────────────────────────
--  V28 — templates keep the whole offer and belong to the agency
--
--  A template now stores everything that repeats between customers: trip
--  basics, travellers, validity and every hotel variant (name, stars, meal,
--  photo, price, note). Customer name, phone and dates are not stored.
--  agency_id is the agency (owner's id), so the owner and every manager see
--  the same templates; created_by is the person who saved it.
--  Only server code reads and writes them, with the service key, after
--  resolving the agency. Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.offer_templates ADD COLUMN IF NOT EXISTS created_by  uuid;
ALTER TABLE public.offer_templates ADD COLUMN IF NOT EXISTS adults      integer NOT NULL DEFAULT 2;
ALTER TABLE public.offer_templates ADD COLUMN IF NOT EXISTS children    integer NOT NULL DEFAULT 0;
ALTER TABLE public.offer_templates ADD COLUMN IF NOT EXISTS expiry_days integer NOT NULL DEFAULT 3;
ALTER TABLE public.offer_templates ADD COLUMN IF NOT EXISTS hotels      jsonb   NOT NULL DEFAULT '[]'::jsonb;

-- Who saved the existing ones
UPDATE public.offer_templates SET created_by = agency_id WHERE created_by IS NULL;

-- Templates saved by managers move to their agency
UPDATE public.offer_templates t
   SET agency_id = m.owner_id
  FROM public.agency_members m
 WHERE m.member_user_id = t.agency_id
   AND m.status = 'active'
   AND t.agency_id <> m.owner_id;

-- Only server code (service key, after resolving the agency) touches templates
DROP POLICY IF EXISTS "Users manage own templates" ON public.offer_templates;
REVOKE ALL ON public.offer_templates FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.offer_templates TO service_role;

CREATE INDEX IF NOT EXISTS offer_templates_agency_idx ON public.offer_templates (agency_id, created_at DESC);

-- Check
SELECT 'MARK ' || string_agg(column_name, ', ' ORDER BY column_name)
  FROM information_schema.columns
 WHERE table_name = 'offer_templates' AND column_name IN ('created_by', 'adults', 'children', 'expiry_days', 'hotels');
