// Data for the TourFlow platform dashboard (/admin). Server only: reads with
// the service key, so every caller must check getPlatformAdmin() first.

import { supabase as adminClient } from './supabase';
import { PLANS, type PlanTier } from './planConfig';
import { accessState, hasAccess, type AccessState } from './billing';

const DAY = 86_400_000;

export interface MemberActivity {
  id: string;
  name: string;
  email: string | null;
  role: 'owner' | 'manager';
  lastSignIn: string | null;
  offers30: number;
  offersTotal: number;
  lastOfferAt: string | null;
  clients: number;
}

export interface AgencyRow {
  id: string;
  agency_name: string | null;
  email: string | null;
  whatsapp: string | null;
  plan_tier: PlanTier | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  paid_until: string | null;
  is_admin: boolean | null;
  created_at: string | null;
  managers: number;
  hasAccess: boolean;
  state: AccessState;
  lastPayment: { amount: number; months: number; plan_tier: string; created_at: string } | null;
  offers30: number;
  viewed30: number;
  selected30: number;
  clients: number;
  lastActivity: string | null;
  members: MemberActivity[];
}

export interface PaymentRow {
  id: string;
  agency_id: string;
  agency_name: string;
  plan_tier: string;
  months: number;
  amount: number;
  paid_until: string;
  note: string | null;
  created_at: string;
}

export interface Health {
  db_bytes: number;
  storage_bytes: number;
  storage_files: number;
  users: number;
  unconfirmed_users: number;
  signins_7d: number;
  no_rls: string[];
  big_tables: { name: string; bytes: number }[];
  overdue_reminders: number;
}

interface ProfileRow {
  id: string; agency_name: string | null; manager_name: string | null; whatsapp: string | null;
  plan_tier: PlanTier | null; subscription_status: string | null; trial_ends_at: string | null;
  paid_until: string | null; is_admin: boolean | null; created_at: string | null;
}

const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

/** Every agency (owners only, the platform admin left out) with its team and activity. */
export async function loadAgencies(): Promise<AgencyRow[]> {
  const since = new Date(Date.now() - 30 * DAY).toISOString();
  const [profiles, members, payments, users, offers, clients] = await Promise.all([
    adminClient.from('agency_profiles')
      .select('id, agency_name, manager_name, whatsapp, plan_tier, subscription_status, trial_ends_at, paid_until, is_admin, created_at')
      .order('created_at', { ascending: false }),
    adminClient.from('agency_members').select('owner_id, member_user_id, display_name, invited_email, status'),
    adminClient.from('agency_payments').select('agency_id, amount, months, plan_tier, created_at').order('created_at', { ascending: false }),
    adminClient.auth.admin.listUsers({ perPage: 1000 }),
    adminClient.from('offers').select('agency_id, created_at, views_count, selected_hotel'),
    adminClient.from('clients').select('agency_owner_id, assigned_manager_id'),
  ]);
  if (profiles.error) throw new Error(profiles.error.message);

  const prof   = new Map((profiles.data as ProfileRow[]).map(p => [p.id, p]));
  const authBy = new Map((users.data?.users ?? []).map(u => [u.id, u]));
  const active = (members.data ?? []).filter(m => m.status === 'active' && m.member_user_id);
  const memberIds = new Set(active.map(m => m.member_user_id as string));
  // An invited manager gets an account (and so a profile) before accepting the
  // invite; they belong to the inviting agency, not a new one of their own.
  const pendingEmails = new Set((members.data ?? [])
    .filter(m => m.status !== 'active' && m.invited_email)
    .map(m => (m.invited_email as string).trim().toLowerCase()));
  const isPendingInvitee = (id: string) => {
    const email = authBy.get(id)?.email?.toLowerCase();
    return !!email && pendingEmails.has(email);
  };

  const offerStats = new Map<string, { total: number; d30: number; viewed: number; selected: number; last: string | null }>();
  for (const o of offers.data ?? []) {
    const s = offerStats.get(o.agency_id) ?? { total: 0, d30: 0, viewed: 0, selected: 0, last: null };
    s.total++;
    if (o.created_at >= since) {
      s.d30++;
      if ((o.views_count ?? 0) > 0) s.viewed++;
      if (o.selected_hotel != null) s.selected++;
    }
    s.last = later(s.last, o.created_at);
    offerStats.set(o.agency_id, s);
  }
  const clientsByManager = new Map<string, number>();
  const clientsByAgency  = new Map<string, number>();
  for (const c of clients.data ?? []) {
    clientsByAgency.set(c.agency_owner_id, (clientsByAgency.get(c.agency_owner_id) ?? 0) + 1);
    if (c.assigned_manager_id) clientsByManager.set(c.assigned_manager_id, (clientsByManager.get(c.assigned_manager_id) ?? 0) + 1);
  }
  const lastPay = new Map<string, AgencyRow['lastPayment']>();
  for (const p of payments.data ?? []) if (!lastPay.has(p.agency_id)) lastPay.set(p.agency_id, p);

  function activity(id: string, role: 'owner' | 'manager', fallbackName: string | null, email: string | null): MemberActivity {
    const s = offerStats.get(id);
    const u = authBy.get(id);
    return {
      id, role,
      name: prof.get(id)?.manager_name?.trim() || fallbackName?.trim() || email || '—',
      email: u?.email ?? email,
      lastSignIn: u?.last_sign_in_at ?? null,
      offers30: s?.d30 ?? 0,
      offersTotal: s?.total ?? 0,
      lastOfferAt: s?.last ?? null,
      clients: clientsByManager.get(id) ?? 0,
    };
  }

  return (profiles.data as ProfileRow[])
    .filter(p => !memberIds.has(p.id) && !p.is_admin && !isPendingInvitee(p.id))
    .map(p => {
      const team = [
        activity(p.id, 'owner', 'Rəhbər', authBy.get(p.id)?.email ?? null),
        ...active.filter(m => m.owner_id === p.id)
          .map(m => activity(m.member_user_id as string, 'manager', m.display_name, m.invited_email)),
      ];
      const sum = (k: 'offers30') => team.reduce((n, t) => n + t[k], 0);
      const stats = team.map(t => offerStats.get(t.id));
      return {
        id: p.id,
        agency_name: p.agency_name,
        email: authBy.get(p.id)?.email ?? null,
        whatsapp: p.whatsapp,
        plan_tier: p.plan_tier,
        subscription_status: p.subscription_status,
        trial_ends_at: p.trial_ends_at,
        paid_until: p.paid_until,
        is_admin: p.is_admin,
        created_at: p.created_at,
        managers: team.length - 1,
        hasAccess: hasAccess(p),
        state: accessState(p),
        lastPayment: lastPay.get(p.id) ?? null,
        offers30: sum('offers30'),
        viewed30: stats.reduce((n, s) => n + (s?.viewed ?? 0), 0),
        selected30: stats.reduce((n, s) => n + (s?.selected ?? 0), 0),
        clients: clientsByAgency.get(p.id) ?? 0,
        lastActivity: team.reduce<string | null>((l, t) => later(later(l, t.lastOfferAt), t.lastSignIn), null),
        members: team,
      };
    });
}

export async function loadPayments(limit = 30): Promise<PaymentRow[]> {
  const { data } = await adminClient.from('agency_payments')
    .select('id, agency_id, plan_tier, months, amount, paid_until, note, created_at')
    .order('created_at', { ascending: false }).limit(limit);
  const ids = [...new Set((data ?? []).map(p => p.agency_id))];
  const { data: names } = ids.length
    ? await adminClient.from('agency_profiles').select('id, agency_name').in('id', ids)
    : { data: [] as { id: string; agency_name: string | null }[] };
  const nameOf = new Map((names ?? []).map(n => [n.id, n.agency_name]));
  return (data ?? []).map(p => ({ ...p, amount: Number(p.amount), agency_name: nameOf.get(p.agency_id)?.trim() || 'Adsız agentlik' }));
}

export async function loadHealth(): Promise<Health | null> {
  const { data, error } = await adminClient.rpc('platform_health');
  if (error) { console.error('[platform_health]', error.message); return null; }
  return data as Health;
}

// Supabase Free plan limits — shown as a reference next to the real numbers
export const FREE_DB_BYTES      = 500 * 1024 * 1024;
export const FREE_STORAGE_BYTES = 1024 * 1024 * 1024;

export type AlertLevel = 'danger' | 'warn' | 'info';
export interface Alert { level: AlertLevel; title: string; detail: string }

const name = (a: AgencyRow) => a.agency_name?.trim() || a.email || 'Adsız agentlik';
const daysTo = (iso: string | null) => iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / DAY) : 0;

/** What needs the owner's attention today, most urgent first. */
export function buildAlerts(agencies: AgencyRow[], health: Health | null): Alert[] {
  const out: Alert[] = [];

  for (const a of agencies) {
    if (a.state === 'trial_ended') out.push({ level: 'danger', title: `${name(a)}: sınaq bitib, giriş bağlıdır`, detail: 'Ödəniş gözlənilir. Əlaqə saxlayın və ya ödənişi qəbul edin.' });
    if (a.state === 'payment_due') out.push({ level: 'danger', title: `${name(a)}: aylıq ödəniş gecikir`, detail: 'Giriş bağlıdır. Ödəniş gələndə "Ödəniş qəbul et" ilə açın.' });
    if (a.state === 'trial' && daysTo(a.trial_ends_at) <= 3) out.push({ level: 'warn', title: `${name(a)}: sınağın bitməsinə ${daysTo(a.trial_ends_at)} gün qalıb`, detail: `${a.offers30} təklif göndərib. Ödəniş barədə yazmaq vaxtıdır.` });
    if (a.state === 'paid' && daysTo(a.paid_until) <= 5) out.push({ level: 'warn', title: `${name(a)}: ödəniş günü ${daysTo(a.paid_until)} gün sonradır`, detail: `${PLANS[a.plan_tier ?? 'growth']?.name ?? ''} planı.` });
    if (a.hasAccess && a.created_at && Date.now() - new Date(a.created_at).getTime() > 3 * DAY && a.offers30 === 0) {
      out.push({ level: 'warn', title: `${name(a)}: 30 gündə heç bir təklif göndərməyib`, detail: 'Platformadan istifadə etmir — kömək təklif edin.' });
    }
    if (a.created_at && Date.now() - new Date(a.created_at).getTime() < 7 * DAY) out.push({ level: 'info', title: `Yeni agentlik: ${name(a)}`, detail: `${PLANS[a.plan_tier ?? 'growth']?.name ?? ''} planı ilə sınağa başlayıb.` });
  }

  if (health) {
    const dbPct = health.db_bytes / FREE_DB_BYTES;
    const stPct = health.storage_bytes / FREE_STORAGE_BYTES;
    if (dbPct >= 0.8) out.push({ level: dbPct >= 0.95 ? 'danger' : 'warn', title: `Supabase: verilənlər bazası ${Math.round(dbPct * 100)}% dolub`, detail: 'Pulsuz planda 500 MB limit var. Planı yoxlayın.' });
    if (stPct >= 0.8) out.push({ level: stPct >= 0.95 ? 'danger' : 'warn', title: `Supabase: fayl yaddaşı ${Math.round(stPct * 100)}% dolub`, detail: 'Pulsuz planda 1 GB limit var.' });
    if (health.no_rls.length) out.push({ level: 'danger', title: `Supabase: ${health.no_rls.length} cədvəldə RLS qorunması yoxdur`, detail: health.no_rls.join(', ') });
    if (health.unconfirmed_users > 0) out.push({ level: 'info', title: `${health.unconfirmed_users} istifadəçi e-poçtunu təsdiqləməyib`, detail: 'Qeydiyyat və ya dəvət yarımçıq qalıb.' });
    if (health.overdue_reminders > 0) out.push({ level: 'info', title: `${health.overdue_reminders} xatırlatma 1 gündən çoxdur gecikir`, detail: 'Menecerlər "Bu gün" siyahısını vaxtında bağlamır.' });
  } else {
    out.push({ level: 'warn', title: 'Supabase məlumatları oxunmadı', detail: 'platform_health funksiyası cavab vermədi.' });
  }

  const order: Record<AlertLevel, number> = { danger: 0, warn: 1, info: 2 };
  return out.sort((x, y) => order[x.level] - order[y.level]);
}
