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
