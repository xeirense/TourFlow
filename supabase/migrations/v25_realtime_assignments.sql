-- ============================================================
--  V25 – Live updates for managers
--
--  When the owner assigns a client, the manager's open "Təkliflərim" /
--  "Müştərilərim" page refreshes at once. Supabase Realtime only sends rows
--  the subscriber may SELECT (RLS), so a manager hears only about their own
--  clients and reminders.
--  Idempotent: safe to run more than once.
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                  WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'clients') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.clients;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                  WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'reminders') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.reminders;
  END IF;
END $$;
