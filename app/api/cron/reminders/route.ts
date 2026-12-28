import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { notify } from '@/lib/notify';
import { PLANS, getEffectivePlan } from '@/lib/planConfig';
import type { SubscriptionStatus, PlanTier } from '@/lib/planConfig';
import { esc as escHtml } from '@/lib/public-offer';

/** Admin client — bypasses RLS, used only in this cron handler */
function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_KEY!;
  return createClient(url, key, { auth: { persistSession: false } });
}

// ── POST /api/cron/reminders — Vercel Cron, daily at 07:00 UTC ───────────────
export async function GET(request: NextRequest) {
  // Protect with CRON_SECRET
  // Fail closed: without CRON_SECRET nobody may run it (Vercel Cron sends
  // "Authorization: Bearer $CRON_SECRET" when the variable is set)
  const secret = process.env.CRON_SECRET?.trim();
  const auth   = request.headers.get('authorization');
  if (!secret) {
    console.error('[cron/reminders] CRON_SECRET is not set — refusing to run');
    return NextResponse.json({ error: 'CRON_SECRET təyin olunmayıb' }, { status: 503 });
  }
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });
  }

  const db = adminClient();
  const now = new Date();
  let created = 0;
  let sent    = 0;
  const errors: string[] = [];

  // Support agency_filter for test/manual runs (limits processing to one agency)
  const agencyFilter = request.nextUrl.searchParams.get('agency_filter') ?? null;

  // Record this run in cron_runs for verifiability (07:00 UTC = 11:00 Baku time)
  const { data: runRow } = await db
    .from('cron_runs')
    .insert({ started_at: now.toISOString(), agency_filter: agencyFilter })
    .select('id')
    .single();
  const runId: number | null = runRow?.id ?? null;

  try {

    // ── 1. Load agencies with their plan tier (optionally filtered for test) ──
    let agencyQuery = db
      .from('agency_profiles')
      .select('id, plan_tier, subscription_status, trial_ends_at');
    if (agencyFilter) {
      agencyQuery = agencyQuery.eq('id', agencyFilter);
    }
    const { data: agencies, error: agErr } = await agencyQuery;
    if (agErr) throw new Error(`agencies: ${agErr.message}`);
    const check = (label: string, e: { message: string } | null) => { if (e) errors.push(`${label}: ${e.message}`); };

    const agencyAutoReminders = new Set<string>(
      (agencies ?? [])
        .filter(a => {
          const tier = getEffectivePlan({
            plan_tier:           a.plan_tier            as PlanTier,
            subscription_status: a.subscription_status  as SubscriptionStatus,
            trial_ends_at:       a.trial_ends_at,
          });
          return PLANS[tier].features.clientReminders;
        })
        .map(a => a.id as string)
    );

    // ── Helper: create each automatic reminder once ───────────────────────────
    // Every kind carries the offer/client id (and the year for birthdays), so
    // "once" is per event. Done reminders count too: a manager who closed
    // "hələ baxmayıb" must not get it again the next morning.
    async function maybeCreateReminder(
      clientId: string, managerId: string, dueAt: Date, kind: string, text: string
    ) {
      const { count, error: cErr } = await db
        .from('reminders')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', clientId)
        .eq('dedupe_key', kind);
      if (cErr) { check(`dedupe ${kind}`, cErr); return; }
      if ((count ?? 0) > 0) return;

      const { error: insErr } = await db.from('reminders').insert({
        client_id:  clientId,
        manager_id: managerId,
        due_at:     dueAt.toISOString(),
        kind,
        text,
        dedupe_key: kind,
      });
      // 23505: a parallel run created it a moment ago (unique index) — fine
      if (insErr && insErr.code !== '23505') { check(`insert ${kind}`, insErr); return; }
      if (!insErr) created++;
    }

    // ── 2. Rule: offer sent 24h+ ago, 0 views ─────────────────────────────────
    const cutoff24h = new Date(now.getTime() - 24 * 3600_000).toISOString();
    // (Before: `.not('customer_response','in',…)` also dropped NULL responses and
    //  `.not('selected_hotel','is not',null)` was an invalid filter — the rule
    //  never produced a reminder.)
    const { data: unviewedOffers, error: e2 } = await db
      .from('offers')
      .select('id, client_id, client_name, agency_id, created_by, destination, expires_at')
      .lt('created_at', cutoff24h)
      .eq('views_count', 0)
      .not('client_id', 'is', null)
      .not('agency_id', 'is', null)
      .is('customer_response', null)
      .is('selected_hotel', null);
    check('rule offer_no_view', e2);

    for (const offer of (unviewedOffers ?? [])) {
      if (!agencyAutoReminders.has(offer.agency_id)) continue;
      // Skip expired offers
      if (offer.expires_at && new Date(offer.expires_at) < now) continue;
      const managerId = offer.created_by ?? offer.agency_id;
      await maybeCreateReminder(
        offer.client_id,
        managerId,
        now,
        `offer_no_view:${offer.id}`,
        `${offer.client_name} hələ baxmayıb (${offer.destination}) — zəng et`,
      );
    }

    // ── 3. Rule: viewed 48h+ ago, no customer_response ───────────────────────
    const cutoff48h = new Date(now.getTime() - 48 * 3600_000).toISOString();
    const { data: viewedNoReply, error: e3 } = await db
      .from('offers')
      .select('id, client_id, client_name, agency_id, created_by, destination, last_viewed_at, expires_at')
      .lt('last_viewed_at', cutoff48h)
      .gt('views_count', 0)
      .is('customer_response', null)
      .is('selected_hotel', null) // skip if hotel already selected
      .not('client_id', 'is', null)
      .not('agency_id', 'is', null);
    check('rule offer_no_reply', e3);

    for (const offer of (viewedNoReply ?? [])) {
      if (!agencyAutoReminders.has(offer.agency_id)) continue;
      // Skip expired offers
      if (offer.expires_at && new Date(offer.expires_at) < now) continue;
      const managerId = offer.created_by ?? offer.agency_id;
      await maybeCreateReminder(
        offer.client_id,
        managerId,
        now,
        `offer_no_reply:${offer.id}`,
        `${offer.client_name} baxdı amma cavab vermədi (${offer.destination}) — izləmə zəngi et`,
      );
    }

    // ── 4. Rule: price_high response — suggest alt offer next day ────────────
    const { data: priceHigh, error: e4 } = await db
      .from('offers')
      .select('id, client_id, client_name, agency_id, created_by, destination, expires_at')
      .eq('customer_response', 'price_high')
      .is('selected_hotel', null) // the client chose a hotel after all
      .is('parent_offer_id', null)
      .not('client_id', 'is', null)
      .not('agency_id', 'is', null);
    check('rule price_high', e4);

    for (const offer of (priceHigh ?? [])) {
      if (!agencyAutoReminders.has(offer.agency_id)) continue;
      // Skip expired offers
      if (offer.expires_at && new Date(offer.expires_at) < now) continue;
      const managerId = offer.created_by ?? offer.agency_id;
      const dueAt = new Date(now.getTime() + 86_400_000); // tomorrow
      await maybeCreateReminder(
        offer.client_id,
        managerId,
        dueAt,
        `price_high_alt:${offer.id}`,
        `${offer.client_name} qiymət yüksək dedi — alternativ təklif göndər`,
      );
    }

    // ── 5. Rule: trip_done 9 months ago → new season offer ───────────────────
    const nineMonthsAgo     = new Date(now.getTime() - 270 * 86_400_000).toISOString();
    const nineMonthsAgoCeil = new Date(now.getTime() - 263 * 86_400_000).toISOString(); // ±7d window
    const { data: tripDoneActivities, error: e5 } = await db
      .from('client_activities')
      .select('client_id, payload, clients(agency_owner_id, assigned_manager_id, full_name, do_not_contact)')
      .eq('type', 'trip_done')
      .gte('created_at', nineMonthsAgo)
      .lte('created_at', nineMonthsAgoCeil);
    check('rule trip_done', e5);

    for (const act of (tripDoneActivities ?? [])) {
      // Many-to-one embed: PostgREST returns an object (the old code expected an array and skipped every row)
      type C = { agency_owner_id: string; assigned_manager_id: string | null; full_name: string; do_not_contact: boolean };
      const raw = act.clients as unknown as C | C[] | null;
      const c = Array.isArray(raw) ? (raw[0] ?? null) : raw;
      if (!c) continue;
      if (!agencyAutoReminders.has(c.agency_owner_id)) continue;
      if (c.do_not_contact) continue; // skip clients who opted out
      const managerId = c.assigned_manager_id ?? c.agency_owner_id;
      const destination = (act.payload as { destination?: string })?.destination ?? '';
      await maybeCreateReminder(
        act.client_id,
        managerId,
        now,
        `trip_done_9m:${act.client_id}`,
        `${c.full_name} keçən il ${destination ? `${destination}a` : 'səfərə'} getdi — yeni mövsüm təklifi göndər`,
      );
    }

    // ── 6. Rule: birthday in 3 days ───────────────────────────────────────────
    // Dates in Baku time (UTC+4, no DST), not the server's UTC
    const in3Days  = new Date(now.getTime() + 4 * 3600_000 + 3 * 86_400_000);
    const monthStr = String(in3Days.getUTCMonth() + 1).padStart(2, '0');
    const dayStr   = String(in3Days.getUTCDate()).padStart(2, '0');

    const { data: bdayClients, error: e6 } = await db
      .from('clients')
      .select('id, full_name, agency_owner_id, assigned_manager_id, birthday, do_not_contact')
      .not('birthday', 'is', null);
    check('rule birthday', e6);

    for (const c of (bdayClients ?? [])) {
      if (!c.birthday) continue;
      if (c.do_not_contact) continue; // skip clients who opted out
      const [, bMonth, bDay] = (c.birthday as string).split('-');
      if (bMonth !== monthStr || bDay !== dayStr) continue;
      if (!agencyAutoReminders.has(c.agency_owner_id)) continue;
      const managerId = c.assigned_manager_id ?? c.agency_owner_id;
      await maybeCreateReminder(
        c.id,
        managerId,
        now,
        `birthday:${c.id}:${in3Days.getUTCFullYear()}`,
        `${c.full_name} — doğum gününə 3 gün qalır, xüsusi təklif hazırla`,
      );
    }

    // ── 7. Notify each due reminder ONCE ─────────────────────────────────────
    // Before: every open overdue reminder was e-mailed again every morning.
    // notified_at is claimed atomically (update … where notified_at is null),
    // so two overlapping runs can't send the same reminder twice.
    let dueQuery = db
      .from('reminders')
      .select('id, manager_id, text')
      .lte('due_at', now.toISOString())
      .is('done_at', null)
      .is('notified_at', null)
      .limit(500);
    if (agencyFilter) {
      // test run: only this agency's people
      const { data: team } = await db.from('agency_members').select('member_user_id')
        .eq('owner_id', agencyFilter).eq('status', 'active');
      dueQuery = dueQuery.in('manager_id', [agencyFilter, ...(team ?? []).map(t => t.member_user_id as string).filter(Boolean)]);
    }
    const { data: dueReminders, error: e7 } = await dueQuery;
    check('due reminders', e7);

    for (const reminder of (dueReminders ?? [])) {
      const { data: claimed, error: clErr } = await db
        .from('reminders')
        .update({ notified_at: new Date().toISOString() })
        .eq('id', reminder.id)
        .is('notified_at', null)
        .select('id');
      if (clErr) { check('claim reminder', clErr); continue; }
      if (!claimed?.length) continue; // another run took it

      const { data: { user } } = await db.auth.admin.getUserById(reminder.manager_id);
      if (!user?.email) continue;

      await notify({
        to:           user.email,
        subject:      `TourFlow: ${reminder.text}`,
        body:         escHtml(reminder.text),
        managerId:    reminder.manager_id,
        telegramText: `🔔 ${reminder.text}`,
        priority:     'LOW', // the "Xatırlatmalar" switch in Ayarlar (lowEnabled); sent once per reminder
      });
      sent++;
    }

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(msg);
    console.error('[cron/reminders]', err);
  } finally {
    // Update cron_runs with final result
    if (runId !== null) {
      await db.from('cron_runs').update({
        finished_at:   new Date().toISOString(),
        created_count: created,
        sent_count:    sent,
        error:         errors.length > 0 ? errors.join('; ') : null,
      }).eq('id', runId);
    }
  }

  return NextResponse.json({ ok: errors.length === 0, created, sent, errors }, { status: errors.length ? 500 : 200 });
}
