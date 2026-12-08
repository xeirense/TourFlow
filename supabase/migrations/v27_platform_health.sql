-- ─────────────────────────────────────────────────────────────────────────────
--  V27 — platform health for the TourFlow admin dashboard (/admin)
--
--  One read-only call that returns what the platform owner should watch in
--  Supabase: database and file storage size, user counts, public tables
--  without row level security, the largest tables and overdue reminders.
--  Only the service key (server code behind the admin check) may call it.
--  Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.platform_health()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'db_bytes',          pg_database_size(current_database()),
    'storage_bytes',     coalesce((SELECT sum((o.metadata->>'size')::bigint) FROM storage.objects o), 0),
    'storage_files',     (SELECT count(*) FROM storage.objects),
    'users',             (SELECT count(*) FROM auth.users),
    'unconfirmed_users', (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NULL),
    'signins_7d',        (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '7 days'),
    'no_rls',            coalesce((
                           SELECT jsonb_agg(c.relname ORDER BY c.relname)
                             FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                            WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
                         ), '[]'::jsonb),
    'big_tables',        coalesce((
                           SELECT jsonb_agg(x) FROM (
                             SELECT c.relname AS name, pg_total_relation_size(c.oid) AS bytes
                               FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                              WHERE n.nspname = 'public' AND c.relkind = 'r'
                              ORDER BY 2 DESC LIMIT 5
                           ) x
                         ), '[]'::jsonb),
    'overdue_reminders', (SELECT count(*) FROM public.reminders WHERE done_at IS NULL AND due_at < now() - interval '1 day')
  );
$$;
REVOKE EXECUTE ON FUNCTION public.platform_health() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.platform_health() TO service_role;

-- Check
SELECT 'MARK ' || (public.platform_health() ? 'db_bytes')::text;
