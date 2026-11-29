-- ─────────────────────────────────────────────────────────────────────────────
--  FULL RESET — deletes ALL agencies, users and their data. Cannot be undone.
--
--  Keeps: the database structure, settings, SMTP, e-mail templates and the
--         seed hotel catalog (source = 'seed').
--  Deletes: every user account, agency profile, offer, client, reminder,
--           note, template, team member, notification log, Telegram link,
--           and hotels added by agencies.
--
--  Why not just delete users in Authentication → Users?
--  offers.agency_id is ON DELETE SET NULL, so offers (with customer names and
--  phones) would stay behind without an owner. This script removes them first.
--
--  Step 1: run only the PREVIEW block and check the numbers.
--  Step 2: run the whole file.
--  Step 3: Storage → hotel-images → select all files → Delete
--          (uploaded logos/photos are files, SQL does not remove them).
-- ─────────────────────────────────────────────────────────────────────────────

-- ── PREVIEW ──────────────────────────────────────────────────────────────────
SELECT 'users'          AS what, count(*) FROM auth.users
UNION ALL SELECT 'offers',          count(*) FROM public.offers
UNION ALL SELECT 'clients',         count(*) FROM public.clients
UNION ALL SELECT 'reminders',       count(*) FROM public.reminders
UNION ALL SELECT 'templates',       count(*) FROM public.offer_templates
UNION ALL SELECT 'team members',    count(*) FROM public.agency_members
UNION ALL SELECT 'agency hotels',   count(*) FROM public.hotels WHERE source <> 'seed'
UNION ALL SELECT 'seed hotels (kept)', count(*) FROM public.hotels WHERE source = 'seed';

-- ── RESET ────────────────────────────────────────────────────────────────────
BEGIN;

DELETE FROM public.offers;                    -- before users (SET NULL would orphan them)
DELETE FROM public.clients;                   -- cascades client_activities, reminders
DELETE FROM public.reminders;
DELETE FROM public.offer_templates;
DELETE FROM public.agency_members;
DELETE FROM public.notification_log;
DELETE FROM public.telegram_connect_tokens;
DELETE FROM public.cron_runs;
DELETE FROM public.hotels WHERE source <> 'seed';
UPDATE public.hotels SET usage_count = 0;     -- test offers bumped these

DELETE FROM auth.users;                       -- cascades agency_profiles and sessions

COMMIT;

-- ── CHECK: everything should be 0 except seed hotels ─────────────────────────
SELECT 'users'          AS what, count(*) FROM auth.users
UNION ALL SELECT 'offers',          count(*) FROM public.offers
UNION ALL SELECT 'clients',         count(*) FROM public.clients
UNION ALL SELECT 'agency profiles', count(*) FROM public.agency_profiles
UNION ALL SELECT 'seed hotels (kept)', count(*) FROM public.hotels WHERE source = 'seed';
