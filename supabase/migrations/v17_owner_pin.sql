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
