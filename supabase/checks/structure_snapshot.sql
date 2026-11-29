-- ─────────────────────────────────────────────────────────────────────────────
--  STRUCTURE SNAPSHOT — lists everything the app relies on in the public schema
--  (+ the storage bucket), one line per object. Run it in two projects and
--  compare: identical output = identical structure. Read-only.
-- ─────────────────────────────────────────────────────────────────────────────
WITH items AS (
  -- tables and their columns
  SELECT 'column' AS kind,
         c.table_name || '.' || c.column_name AS name,
         c.data_type || CASE WHEN c.is_nullable = 'NO' THEN ' not null' ELSE '' END
           || CASE WHEN c.is_generated = 'ALWAYS' THEN ' generated' ELSE '' END AS detail
    FROM information_schema.columns c
   WHERE c.table_schema = 'public'
  UNION ALL
  -- RLS switched on
  SELECT 'rls', c.relname, c.relrowsecurity::text
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r'
  UNION ALL
  -- policies
  SELECT 'policy', tablename || ': ' || policyname, cmd || ' ' || roles::text
    FROM pg_policies WHERE schemaname IN ('public', 'storage')
  UNION ALL
  -- functions (signature + security definer + who may call them)
  SELECT 'function', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         CASE WHEN p.prosecdef THEN 'definer' ELSE 'invoker' END
         || ' anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')
         || ' auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')
         || ' svc='  || has_function_privilege('service_role', p.oid, 'EXECUTE')
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f'
     AND p.proname NOT LIKE 'gtrgm%' AND p.proname NOT LIKE 'gin_%' AND p.proname NOT LIKE '%similarity%'
     AND p.proname NOT IN ('set_limit', 'show_limit', 'show_trgm')
  UNION ALL
  -- triggers
  SELECT 'trigger', event_object_table || ': ' || trigger_name, action_timing || ' ' || event_manipulation
    FROM information_schema.triggers WHERE trigger_schema IN ('public', 'auth')
  UNION ALL
  -- table permissions for the API roles
  SELECT 'grant', c.relname || ' → ' || r.rolname,
         concat_ws(',',
           CASE WHEN has_table_privilege(r.rolname, c.oid, 'SELECT') THEN 'S' END,
           CASE WHEN has_table_privilege(r.rolname, c.oid, 'INSERT') THEN 'I' END,
           CASE WHEN has_table_privilege(r.rolname, c.oid, 'UPDATE') THEN 'U' END,
           CASE WHEN has_table_privilege(r.rolname, c.oid, 'DELETE') THEN 'D' END)
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) r(rolname)
   WHERE n.nspname = 'public' AND c.relkind = 'r'
  UNION ALL
  -- check constraints
  SELECT 'check', conrelid::regclass::text || ': ' || conname, pg_get_constraintdef(oid)
    FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace
  UNION ALL
  -- storage bucket
  SELECT 'bucket', id, 'public=' || public || ' limit=' || coalesce(file_size_limit::text, '-')
    FROM storage.buckets WHERE id = 'hotel-images'
)
SELECT kind, count(*) AS objects, md5(string_agg(name || ' | ' || detail, E'\n' ORDER BY name)) AS fingerprint
  FROM items GROUP BY kind
UNION ALL
SELECT 'ALL', count(*), md5(string_agg(kind || ' ' || name || ' | ' || detail, E'\n' ORDER BY kind, name)) FROM items
ORDER BY 1;
