import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { linkPendingInvite, getCurrentUserRole, getTeam, type CurrentUserRole } from '@/lib/role';
import { SOURCE_LABELS, type ClientSource } from '@/lib/types';
import { agencyHasFeature } from '@/lib/plan-server';
import CopyButton from './CopyButton';
import WhatsAppMsgButton from './WhatsAppMsgButton';
import OfferMenu from './OfferMenu';
import TodayReminders from './TodayReminders';
import Onboarding, { type OnboardingStep } from './Onboarding';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';
import AssignClient from './clients/AssignClient';
import { formatPhone } from '@/lib/phone';

// ─── Row type from offers table ───────────────────────────────────────────────
interface OfferRow {
  id: string;
  client_name: string;
  destination: string;
  date_range: string;
  nights: number;
  hotels: { name: string; price: number; currency: string }[];
  created_at: string;
  views_count: number | null;
  selected_hotel: string | null;
  status: string | null;
  customer_response: string | null;
  expires_at: string | null;
  last_viewed_at: string | null;
  parent_offer_id: string | null;
  customer_note: string | null;
  created_by: string | null;
  agency_id: string;
  client_phone: string | null;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('az-AZ', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

function timeAgo(iso: string): string {
  const diff  = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  if (mins < 1)   return 'indicə';
  if (mins < 60)  return `${mins} dəq əvvəl`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} saat əvvəl`;
  const days  = Math.floor(hours / 24);
  if (days < 30)  return `${days} gün əvvəl`;
  return formatDate(iso);
}

// Offer status filter (owner): one signal per offer, same order as the pill
type OfferStatusKey = '' | 'waiting' | 'viewed' | 'responded' | 'selected';
const OFFER_STATUS: { key: OfferStatusKey; label: string }[] = [
  { key: '',          label: 'Hamısı' },
  { key: 'waiting',   label: 'Açılmayıb' },
  { key: 'viewed',    label: 'Baxılıb' },
  { key: 'responded', label: 'Cavab verib' },
  { key: 'selected',  label: 'Otel seçib' },
];
function offerStatus(o: Pick<OfferRow, 'status' | 'customer_response' | 'views_count'>): Exclude<OfferStatusKey, ''> {
  if (o.status === 'selected') return 'selected';
  if (o.customer_response)     return 'responded';
  if ((o.views_count ?? 0) > 0) return 'viewed';
  return 'waiting';
}

/** "Aysel Məmmədova" → "Aysel M." */
function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2 || name.includes('@')) return name;
  return `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  const { user } = await getAuth();
  if (!user) redirect('/login');

  // Joins the team that invited this e-mail before anything reads the role
  await linkPendingInvite();
  const me = await getCurrentUserRole();

  const reqHeaders = await headers();
  const host    = reqHeaders.get('host') ?? '';
  const proto   = host.startsWith('localhost') ? 'http' : 'https';
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? (host ? `${proto}://${host}` : '');

  return me.role === 'owner'
    ? <OwnerDashboard me={me} sp={sp} siteUrl={siteUrl} />
    : <ManagerDashboard me={me} siteUrl={siteUrl} />;
}

const OFFER_COLUMNS = 'id, client_name, destination, date_range, nights, hotels, created_at, views_count, selected_hotel, status, customer_response, expires_at, last_viewed_at, parent_offer_id, customer_note, created_by, agency_id, client_phone';

// ═════════════════════════════════════════════════════════════════════════════
//  MANAGER — personal workspace: new leads first, today's work, own offers
// ═════════════════════════════════════════════════════════════════════════════
async function ManagerDashboard({ me, siteUrl }: { me: CurrentUserRole; siteUrl: string }) {
  const { supabase } = await getAuth();

  const [{ data: profile }, { data: offersData }, { data: remindersData }, { data: newLeadsData }, canAltOffer] = await Promise.all([
    supabase.from('agency_profiles').select('whatsapp').eq('id', me.userId).maybeSingle<{ whatsapp: string | null }>(),
    supabase.from('offers').select(OFFER_COLUMNS).eq('agency_id', me.userId)
      .order('created_at', { ascending: false }).limit(100),
    supabase.from('reminders').select('id, text, kind, due_at, client_id, clients(full_name, phone)')
      .eq('manager_id', me.userId).lte('due_at', new Date().toISOString()).is('done_at', null)
      .order('due_at', { ascending: true }).limit(10),
    supabase.from('clients').select('id, full_name, phone, interest, source, assigned_at')
      .eq('assigned_manager_id', me.userId).eq('is_new_assignment', true)
      .order('assigned_at', { ascending: false }).limit(20),
    agencyHasFeature(me.agencyOwnerId, 'alternativeOffer'),
  ]);

  const offers   = (offersData ?? []) as OfferRow[];
  const newLeads = (newLeadsData ?? []) as {
    id: string; full_name: string; phone: string; interest: string | null; source: ClientSource | null; assigned_at: string | null;
  }[];
  const viewed   = offers.filter(o => (o.views_count ?? 0) > 0).length;
  const selected = offers.filter(o => o.status === 'selected').length;
  const firstName = me.fullName.includes('@') ? '' : me.fullName.split(/\s+/)[0];

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PageTitle
        title={firstName ? `Salam, ${firstName}` : 'Təkliflərim'}
        subtitle={`${me.agencyName} · sizin iş masanız`}
        actions={
          <Link href="/create" className="btn btn-md btn-primary">
            <Icon name="plus" className="w-4 h-4" strokeWidth={2} />
            Yeni təklif
          </Link>
        }
      />

      {/* ── New leads from the owner ─────────────────────────────────── */}
      <section className={`card ${newLeads.length ? 'border-brand-300 ring-1 ring-brand-100' : ''}`}>
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-2 min-w-0">
            <Icon name="inbox" className="w-4 h-4 text-brand-600 flex-shrink-0" />
            <span className="truncate">
              {newLeads.length ? `Sizə yeni müştəri təyin olunub (${newLeads.length})` : 'Yeni təyin olunmuş müştəri yoxdur'}
            </span>
          </h2>
          <Link href="/dashboard/clients" className="text-xs text-slate-500 hover:text-ink flex-shrink-0">Müştərilərim</Link>
        </div>
        {newLeads.length === 0 ? (
          <p className="px-4 sm:px-5 py-4 text-sm text-slate-500">
            Rəhbər sizə müştəri təyin edəndə burada görünəcək, e-poçt (və Telegram qoşulubsa, mesaj) gələcək.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {newLeads.map(l => (
              <li key={l.id} className="px-4 sm:px-5 py-3 flex items-center gap-3">
                <Link href={`/dashboard/clients/${l.id}`} className="flex-1 min-w-0 group">
                  <p className="text-sm font-medium text-ink group-hover:underline truncate flex items-center gap-2">
                    <span className="pill pill-strong flex-shrink-0">Yeni</span>
                    <span className="truncate">{l.full_name}</span>
                  </p>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    <span className="tabular-nums">{formatPhone(l.phone)}</span>
                    {l.interest && <> · {l.interest}</>}
                    {l.source && <> · {SOURCE_LABELS[l.source]}</>}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Rəhbər təyin etdi{l.assigned_at && <> · {timeAgo(l.assigned_at)}</>}
                  </p>
                </Link>
                <Link href={`/create?clientId=${encodeURIComponent(l.id)}`} className="btn btn-sm btn-primary flex-shrink-0">
                  Təklif hazırla <span aria-hidden>→</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Today ────────────────────────────────────────────────────── */}
      <TodayReminders reminders={(remindersData ?? []) as unknown as Parameters<typeof TodayReminders>[0]['reminders']} />

      {/* ── My numbers ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Göndərilən" value={offers.length} />
        <Kpi label="Baxılan"    value={viewed}   hint={offers.length ? `${Math.round((viewed / offers.length) * 100)}%` : undefined} />
        <Kpi label="Otel seçən" value={selected} accent />
      </div>

      <OffersList
        title="Son təkliflərim"
        offers={offers}
        siteUrl={siteUrl}
        waNumber={(profile?.whatsapp ?? '').replace(/\D/g, '')}
        canAltOffer={canAltOffer}
      />
    </main>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
//  OWNER — the whole team: workload per manager, filters, every offer
// ═════════════════════════════════════════════════════════════════════════════
async function OwnerDashboard({ me, sp, siteUrl }: { me: CurrentUserRole; sp: Record<string, string>; siteUrl: string }) {
  const { supabase } = await getAuth();
  const team = await getTeam(me.userId);
  const allIds  = team.map(t => t.id);
  const hasTeam = team.length > 1;
  const nameOf: Record<string, string> = Object.fromEntries(team.map(t => [t.id, t.isOwner ? 'Siz' : t.name]));

  const mgr    = sp.m && allIds.includes(sp.m) ? sp.m : '';
  const status = (OFFER_STATUS.some(s => s.key === sp.s) ? sp.s : '') as OfferStatusKey;
  const since  = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const [
    { data: profile }, { data: offersData }, { data: remindersData },
    { data: clientLoad }, { data: offerLoad }, { count: memberCount }, canAltOffer,
  ] = await Promise.all([
    supabase.from('agency_profiles').select('whatsapp, agency_logo, agency_name, telegram_chat_id').eq('id', me.userId)
      .maybeSingle<{ whatsapp: string | null; agency_logo: string | null; agency_name: string | null; telegram_chat_id: number | null }>(),
    supabase.from('offers').select(OFFER_COLUMNS).in('agency_id', mgr ? [mgr] : allIds)
      .order('created_at', { ascending: false }).limit(100),
    supabase.from('reminders').select('id, text, kind, due_at, client_id, clients(full_name, phone)')
      .eq('manager_id', me.userId).lte('due_at', new Date().toISOString()).is('done_at', null)
      .order('due_at', { ascending: true }).limit(10),
    // Workload: who holds how many cards, how many not opened yet
    hasTeam
      ? supabase.from('clients').select('assigned_manager_id, is_new_assignment').eq('agency_owner_id', me.userId).limit(5000)
      : Promise.resolve({ data: [] }),
    hasTeam
      ? supabase.from('offers').select('agency_id, status').in('agency_id', allIds).gte('created_at', since).limit(5000)
      : Promise.resolve({ data: [] }),
    supabase.from('agency_members').select('id', { count: 'exact', head: true }).eq('owner_id', me.userId),
    agencyHasFeature(me.userId, 'alternativeOffer'),
  ]);

  const allOffers = (offersData ?? []) as OfferRow[];
  const offers    = status ? allOffers.filter(o => offerStatus(o) === status) : allOffers;

  const load: Record<string, { clients: number; unopened: number; offers: number; selected: number }> = {};
  for (const t of team) load[t.id] = { clients: 0, unopened: 0, offers: 0, selected: 0 };
  let unassigned = 0;
  for (const c of (clientLoad ?? []) as { assigned_manager_id: string | null; is_new_assignment: boolean }[]) {
    if (!c.assigned_manager_id) { unassigned++; continue; }
    const l = load[c.assigned_manager_id]; if (!l) continue;
    l.clients++; if (c.is_new_assignment) l.unopened++;
  }
  for (const o of (offerLoad ?? []) as { agency_id: string; status: string | null }[]) {
    const l = load[o.agency_id]; if (!l) continue;
    l.offers++; if (o.status === 'selected') l.selected++;
  }

  const viewedCount    = allOffers.filter(o => (o.views_count ?? 0) > 0).length;
  const respondedCount = allOffers.filter(o => o.customer_response).length;
  const selectedCount  = allOffers.filter(o => o.status === 'selected').length;
  const conversion     = allOffers.length ? Math.round((selectedCount / allOffers.length) * 100) : 0;

  const prof = profile;
  const onboarding: OnboardingStep[] = [
    { key: 'profile',  icon: 'building', title: 'Agentlik profilini doldurun', desc: 'Ad və WhatsApp nömrəsi müştərinin gördüyü təklif səhifəsində göstərilir.', href: '/dashboard/settings', cta: 'Profil',     done: !!(prof?.agency_name && prof?.whatsapp) },
    { key: 'logo',     icon: 'image',    title: 'Loqonu yükləyin',             desc: 'Hər təklif agentliyinizin brendi ilə açılsın.',                                 href: '/dashboard/settings', cta: 'Yüklə',      done: !!prof?.agency_logo },
    { key: 'offer',    icon: 'file',     title: 'İlk təklifi göndərin',         desc: 'Kataloqdan otel seçin, linki müştəriyə WhatsApp-la göndərin.',                  href: '/create',             cta: 'Yarat',      done: allOffers.length > 0 },
    { key: 'team',     icon: 'users',    title: 'Menecerləri dəvət edin',       desc: 'Müştəriləri menecerlərə təyin edin, hamısının nəticəsi bir paneldə görünsün.',  href: '/dashboard/team',     cta: 'Dəvət et',   done: (memberCount ?? 0) > 0 },
    { key: 'telegram', icon: 'send',     title: 'Telegram bildirişlərini qoşun', desc: 'Müştəri təklifi açanda telefonunuza dərhal mesaj gəlsin.',                    href: '/dashboard/settings', cta: 'Qoş',        done: !!prof?.telegram_chat_id },
  ];

  const assignTeam = team.map(t => ({
    id: t.id,
    name: t.isOwner ? `${t.name} (siz)` : t.name,
    clients: load[t.id]?.clients ?? 0,
    unopened: load[t.id]?.unopened ?? 0,
  }));

  function filterHref(key: 'm' | 's', val: string) {
    const p = new URLSearchParams();
    const next = { m: mgr, s: status, [key]: val };
    if (next.m) p.set('m', next.m);
    if (next.s) p.set('s', next.s);
    const q = p.toString();
    return q ? `/dashboard?${q}` : '/dashboard';
  }
  const chipCls = (active: boolean) =>
    `inline-flex items-center h-8 px-3 rounded-full border text-xs font-medium whitespace-nowrap transition-colors ${active ? 'bg-ink text-white border-ink' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-ink'}`;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PageTitle
        title="Təkliflər"
        subtitle={hasTeam ? `${me.agencyName} · bütün komandanın işi` : 'Göndərdiyiniz təkliflər və müştərilərin reaksiyası'}
        actions={hasTeam ? <AssignClient team={assignTeam} compact /> : undefined}
      />

      <Onboarding steps={onboarding} userId={me.userId} />

      {/* ── Team KPIs ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Göndərilib"   value={allOffers.length} />
        <Kpi label="Baxılıb"      value={viewedCount}    hint={allOffers.length ? `${Math.round((viewedCount / allOffers.length) * 100)}%` : undefined} />
        <Kpi label="Cavab verib"  value={respondedCount} />
        <Kpi label="Otel seçib"   value={selectedCount}  hint={allOffers.length ? `${conversion}% dönüşüm` : undefined} accent />
      </div>

      {/* ── Workload per manager ─────────────────────────────────────── */}
      {hasTeam && (
        <section className="card">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink">Komandanın yükü</h2>
            <span className="text-xs text-slate-500">
              {unassigned > 0 ? <Link href="/dashboard/clients?m=none" className="hover:text-ink">{unassigned} müştəri təyin olunmayıb</Link> : 'son 30 gün'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="font-medium px-4 sm:px-5 py-2">Menecer</th>
                  <th className="font-medium px-2 py-2 text-right">Müştəri</th>
                  <th className="font-medium px-2 py-2 text-right">Açılmayıb</th>
                  <th className="font-medium px-2 py-2 text-right hidden sm:table-cell">Təklif (30 gün)</th>
                  <th className="font-medium px-4 sm:px-5 py-2 text-right hidden sm:table-cell">Otel seçib</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {team.map(t => {
                  const l = load[t.id];
                  return (
                    <tr key={t.id} className={mgr === t.id ? 'bg-slate-50' : ''}>
                      <td className="px-4 sm:px-5 py-2.5">
                        <Link href={filterHref('m', mgr === t.id ? '' : t.id)} className="text-ink hover:underline">
                          {t.isOwner ? `${t.name} (siz)` : t.name}
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <Link href={`/dashboard/clients?m=${t.id}`} className="hover:underline">{l.clients}</Link>
                      </td>
                      <td className={`px-2 py-2.5 text-right tabular-nums ${l.unopened ? 'text-brand-700 font-medium' : 'text-slate-400'}`}>{l.unopened}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums hidden sm:table-cell">{l.offers}</td>
                      <td className="px-4 sm:px-5 py-2.5 text-right tabular-nums hidden sm:table-cell">{l.selected}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <TodayReminders reminders={(remindersData ?? []) as unknown as Parameters<typeof TodayReminders>[0]['reminders']} />

      {/* ── Filters ──────────────────────────────────────────────────── */}
      <div className="space-y-2">
        {hasTeam && (
          <form method="GET" className="flex items-center gap-2">
            <select name="m" defaultValue={mgr} aria-label="Menecer" className="input h-9 text-sm flex-1 min-w-0 sm:flex-none sm:w-72">
              <option value="">Bütün menecerlər ({team.length})</option>
              {team.map(t => (
                <option key={t.id} value={t.id}>
                  {t.isOwner ? `${t.name} (siz)` : t.name} — {load[t.id]?.offers ?? 0} təklif
                </option>
              ))}
            </select>
            {status && <input type="hidden" name="s" value={status} />}
            <button type="submit" className="btn btn-sm btn-secondary h-9">Göstər</button>
          </form>
        )}
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
          {OFFER_STATUS.map(s => (
            <Link key={s.key || 'all'} href={filterHref('s', s.key)} className={chipCls(status === s.key)}>{s.label}</Link>
          ))}
        </div>
      </div>

      <OffersList
        title={mgr ? `${nameOf[mgr]} — təkliflər` : 'Son təkliflər'}
        offers={offers}
        siteUrl={siteUrl}
        waNumber={(profile?.whatsapp ?? '').replace(/\D/g, '')}
        canAltOffer={canAltOffer}
        senderOf={hasTeam ? (o => {
          const id = o.created_by ?? o.agency_id;
          return id === me.userId ? 'Siz' : nameOf[id] ? shortName(nameOf[id]) : null;
        }) : undefined}
        emptyText={status || mgr ? 'Bu filtrə uyğun təklif yoxdur' : undefined}
      />
    </main>
  );
}

// ─── Offers list (both views) ─────────────────────────────────────────────────
function OffersList({
  title, offers, siteUrl, waNumber, canAltOffer, senderOf, emptyText,
}: {
  title: string;
  offers: OfferRow[];
  siteUrl: string;
  waNumber: string;
  canAltOffer: boolean;
  senderOf?: (o: OfferRow) => string | null;
  emptyText?: string;
}) {
  return (
    <section className="card">
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink truncate">{title}</h2>
        <span className="text-xs text-slate-500">{offers.length}</span>
      </div>

      {offers.length === 0 ? (
        emptyText ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">{emptyText}</p>
        ) : (
          <div className="px-5 py-16 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Icon name="inbox" className="w-6 h-6" />
            </div>
            <p className="text-ink font-medium text-sm mt-4">Hələ təklif göndərməmisiniz</p>
            <p className="text-slate-500 text-sm mt-1">İlk təklifi yaradın və linki müştəriyə WhatsApp-la göndərin.</p>
            <Link href="/create" className="btn btn-md btn-primary mt-5">
              <Icon name="plus" className="w-4 h-4" strokeWidth={2} />
              Yeni təklif
            </Link>
          </div>
        )
      ) : (
        <ul className="divide-y divide-slate-100">
          {offers.map(offer => {
            const offerUrl      = `${siteUrl}/offer/${offer.id}`;
            const isExpired     = offer.expires_at ? new Date(offer.expires_at) < new Date() : false;
            const expiresInDays = offer.expires_at
              ? Math.ceil((new Date(offer.expires_at).getTime() - Date.now()) / 86_400_000)
              : null;
            const sender = senderOf?.(offer) ?? null;

            return (
              <li key={offer.id} className="px-4 sm:px-5 py-4 hover:bg-slate-50/60 transition-colors">
                <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-6">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-ink text-sm">{offer.client_name}</span>
                      <span className="text-slate-300">/</span>
                      <span className="text-sm text-slate-600">{offer.destination}</span>
                      {offer.parent_offer_id && <span className="pill pill-neutral">Alternativ</span>}
                      {sender && <span className="pill pill-neutral">Menecer: {sender}</span>}
                    </div>

                    <div className="flex items-center gap-x-4 gap-y-1 mt-1.5 flex-wrap text-xs text-slate-500">
                      {offer.date_range && (
                        <span className="inline-flex items-center gap-1">
                          <Icon name="calendar" className="w-3.5 h-3.5 text-slate-400" />
                          {offer.date_range}
                        </span>
                      )}
                      {offer.hotels?.length > 0 && (
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <Icon name="bed" className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          <span className="truncate max-w-[220px] sm:max-w-[260px]">
                            {offer.hotels.length === 1 ? offer.hotels[0].name : `${offer.hotels.length} otel variantı`}
                          </span>
                        </span>
                      )}
                      <span>{formatDate(offer.created_at)}</span>
                    </div>

                    {offer.customer_note && (
                      <p className="mt-2 text-xs text-slate-600 border-l-2 border-brand-300 pl-2.5 max-w-lg">
                        <span className="text-slate-400">Müştərinin qeydi: </span>
                        {offer.customer_note}
                      </p>
                    )}
                  </div>

                  <div className="md:w-56 flex-shrink-0 min-w-0">
                    <StatusPill offer={offer} />
                    <p className="text-xs text-slate-500 mt-1">
                      {isExpired ? (
                        <span className="text-red-600">Müddəti bitib</span>
                      ) : (
                        <>
                          {offer.last_viewed_at ? `Son baxış ${timeAgo(offer.last_viewed_at)}` : 'Hələ açılmayıb'}
                          {expiresInDays !== null && expiresInDays <= 7 && (
                            <span className="text-slate-400"> · {expiresInDays} gün qalıb</span>
                          )}
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <WhatsAppMsgButton
                      clientName={offer.client_name}
                      destination={offer.destination}
                      dateRange={offer.date_range}
                      nights={offer.nights}
                      hotelsCount={offer.hotels?.length ?? 0}
                      offerLink={offerUrl}
                      clientPhone={offer.client_phone ?? undefined}
                      waNumber={waNumber}
                    />
                    <CopyButton url={offerUrl} />
                    <OfferMenu
                      offerId={offer.id}
                      previewUrl={`${offerUrl}?preview=1`}
                      showAlternative={canAltOffer && offer.customer_response === 'price_high'}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ─── KPI card ─────────────────────────────────────────────────────────────────
function Kpi({ label, value, hint, accent }: { label: string; value: number; hint?: string; accent?: boolean }) {
  return (
    <div className="card px-4 py-4">
      <p className="section-title">{label}</p>
      <div className="flex items-baseline gap-2 mt-2">
        <p className={`text-2xl font-semibold tracking-tight ${accent ? 'text-brand-700' : 'text-ink'}`}>{value}</p>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

// ─── Status pill: one clear signal per offer ─────────────────────────────────
function StatusPill({ offer }: { offer: OfferRow }) {
  if (offer.status === 'selected') {
    return (
      <span className="pill pill-strong max-w-full">
        <Icon name="check" className="w-3 h-3 flex-shrink-0" strokeWidth={2.5} />
        <span className="truncate">Seçdi: {offer.selected_hotel}</span>
      </span>
    );
  }
  switch (offer.customer_response) {
    case 'interested':     return <span className="pill pill-brand">Maraqlanır</span>;
    case 'price_high':     return <span className="pill pill-neutral">Qiymət yüksəkdir</span>;
    case 'not_interested': return <span className="pill pill-neutral text-slate-400">Maraqlanmır</span>;
  }
  if ((offer.views_count ?? 0) > 0) {
    return <span className="pill pill-neutral">Baxılıb · {offer.views_count}</span>;
  }
  return <span className="pill pill-neutral text-slate-400">Gözlənilir</span>;
}
