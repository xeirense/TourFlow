import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { linkPendingInvite, getCurrentUserRole, getTeam, type CurrentUserRole } from '@/lib/role';
import { SOURCE_LABELS, type ClientSource } from '@/lib/types';
import { agencyHasFeature } from '@/lib/plan-server';
import TodayReminders from './TodayReminders';
import LiveRefresh from './LiveRefresh';
import OffersBoard, { type BoardOffer } from './OffersBoard';
import { parseOfferStatus, OFFER_PERIODS, OFFER_LIST_LIMIT, parseOfferPeriod, dayGroup } from './offer-status';
import Onboarding, { type OnboardingStep } from './Onboarding';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';
import AssignClient from './clients/AssignClient';
import { formatPhone } from '@/lib/phone';
import { personLabel } from '@/lib/people';
import { siteUrl as siteUrlOf } from '@/lib/site';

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
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Baku',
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

// One status per offer, same order as the filter chips
function offerStatus(o: Pick<OfferRow, 'status' | 'customer_response' | 'views_count'>): BoardOffer['status'] {
  if (o.status === 'selected') return 'selected';
  if (o.customer_response)     return 'responded';
  if ((o.views_count ?? 0) > 0) return 'viewed';
  return 'waiting';
}

// Needs a call or message now: the client chose a hotel, or looked at the offer
// and said nothing. Only recent activity on offers that are still valid.
const CONTACT_WINDOW_MS = 14 * 86_400_000;
function needsContact(o: OfferRow): boolean {
  if (o.expires_at && new Date(o.expires_at) < new Date()) return false;
  if (!o.last_viewed_at || Date.now() - new Date(o.last_viewed_at).getTime() > CONTACT_WINDOW_MS) return false;
  return o.status === 'selected' || ((o.views_count ?? 0) > 0 && !o.customer_response);
}

function pillOf(o: OfferRow): BoardOffer['pill'] {
  if (o.status === 'selected') return { label: `Seçdi: ${o.selected_hotel ?? ''}`, tone: 'strong' };
  switch (o.customer_response) {
    case 'interested':     return { label: 'Maraqlanır', tone: 'brand' };
    case 'price_high':     return { label: 'Qiymət yüksəkdir', tone: 'warning' };
    case 'not_interested': return { label: 'Maraqlanmır', tone: 'muted' };
  }
  if ((o.views_count ?? 0) > 0) return { label: `Baxılıb · ${o.views_count}`, tone: 'viewed' };
  return { label: 'Gözlənilir', tone: 'muted' };
}

/** Server-side shaping: the client list gets ready strings, so nothing differs on hydration. */
function toBoard(o: OfferRow, sender: string | null): BoardOffer {
  const expired = o.expires_at ? new Date(o.expires_at) < new Date() : false;
  const daysLeft = o.expires_at ? Math.ceil((new Date(o.expires_at).getTime() - Date.now()) / 86_400_000) : null;
  return {
    id: o.id,
    clientName: o.client_name,
    destination: o.destination,
    dateRange: o.date_range,
    nights: o.nights,
    hotelsCount: o.hotels?.length ?? 0,
    hotelLabel: o.hotels?.length ? (o.hotels.length === 1 ? o.hotels[0].name : `${o.hotels.length} otel variantı`) : null,
    created: formatDate(o.created_at),
    group: dayGroup(o.created_at),
    seen: expired ? 'Müddəti bitib' : o.last_viewed_at ? `Son baxış ${timeAgo(o.last_viewed_at)}` : 'Hələ açılmayıb',
    seenMuted: expired,
    expiresSoon: !expired && daysLeft !== null && daysLeft <= 7 ? `${daysLeft} gün qalıb` : null,
    isAlternative: !!o.parent_offer_id,
    customerNote: o.customer_note,
    sender,
    clientPhone: o.client_phone,
    status: offerStatus(o),
    contact: needsContact(o),
    pill: pillOf(o),
    priceHigh: o.customer_response === 'price_high',
    // Same buckets as analytics "Satışın dəyəri": open / price-high (not sold, still valid)
    bucket: o.status === 'selected' || expired || o.customer_response === 'not_interested' ? null
          : o.customer_response === 'price_high' ? 'price_high' : 'open',
  };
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
  const siteUrl = siteUrlOf() || (host ? `${proto}://${host}` : '');

  return me.role === 'owner'
    ? <OwnerDashboard me={me} sp={sp} siteUrl={siteUrl} />
    : <ManagerDashboard me={me} sp={sp} siteUrl={siteUrl} />;
}

/** Limits an offers query to the chosen period (by the day the offer was sent). */
function offersSince<Q extends { gte: (col: string, v: string) => Q }>(q: Q, period: string): Q {
  const days = OFFER_PERIODS.find(p => p.key === period)?.days;
  return days ? q.gte('created_at', new Date(Date.now() - days * 86_400_000).toISOString()) : q;
}

const OFFER_COLUMNS = 'id, client_name, destination, date_range, nights, hotels, created_at, views_count, selected_hotel, status, customer_response, expires_at, last_viewed_at, parent_offer_id, customer_note, created_by, agency_id, client_phone';

// ═════════════════════════════════════════════════════════════════════════════
//  MANAGER — personal workspace: new leads first, today's work, own offers
// ═════════════════════════════════════════════════════════════════════════════
async function ManagerDashboard({ me, sp, siteUrl }: { me: CurrentUserRole; sp: Record<string, string>; siteUrl: string }) {
  const status = parseOfferStatus(sp.s);
  const period = parseOfferPeriod(sp.p);
  const { supabase } = await getAuth();

  const [{ data: profile }, { data: offersData }, { data: remindersData }, { data: newLeadsData }, canAltOffer] = await Promise.all([
    supabase.from('agency_profiles').select('whatsapp').eq('id', me.userId).maybeSingle<{ whatsapp: string | null }>(),
    offersSince(supabase.from('offers').select(OFFER_COLUMNS).eq('agency_id', me.userId), period)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(OFFER_LIST_LIMIT),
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
  const firstName = me.fullName.includes('@') ? '' : me.fullName.split(/\s+/)[0];

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PageTitle
        title={firstName ? `Salam, ${firstName}` : 'Təkliflərim'}
        subtitle={`${me.agencyName} · şəxsi iş sahəsi`}
        actions={
          <Link href="/create" className="btn btn-md btn-primary">
            <Icon name="plus" className="w-4 h-4" strokeWidth={2} />
            Yeni təklif
          </Link>
        }
      />

      {/* ── Today: new clients from the owner first, then reminders ─────── */}
      <LiveRefresh userId={me.userId} />
      <TodayReminders
        reminders={(remindersData ?? []) as unknown as Parameters<typeof TodayReminders>[0]['reminders']}
        newLeads={newLeads.map(l => ({
          id: l.id,
          full_name: l.full_name,
          meta: [formatPhone(l.phone), l.interest, l.source ? SOURCE_LABELS[l.source] : null, l.assigned_at ? timeAgo(l.assigned_at) : null]
            .filter(Boolean).join(' · '),
        }))}
      />

      <OffersBoard
        title="Son təkliflərim"
        offers={offers.map(o => toBoard(o, null))}
        period={period}
        limitHit={offers.length >= OFFER_LIST_LIMIT}
        siteUrl={siteUrl}
        waNumber={(profile?.whatsapp ?? '').replace(/\D/g, '')}
        canAltOffer={canAltOffer}
        initialStatus={status}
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
  // Full names everywhere; "(Siz)" only for the signed-in owner
  const nameOf: Record<string, string> = Object.fromEntries(team.map(t => [t.id, personLabel(t.name, t.id === me.userId)]));

  const mgr    = sp.m && allIds.includes(sp.m) ? sp.m : '';
  const status = parseOfferStatus(sp.s);
  const period = parseOfferPeriod(sp.p);

  const [
    { data: profile }, { data: offersData }, { data: remindersData },
    { data: clientLoad }, { count: memberCount }, canAltOffer, { count: everOffers },
  ] = await Promise.all([
    supabase.from('agency_profiles').select('whatsapp, agency_logo, agency_name, telegram_chat_id').eq('id', me.userId)
      .maybeSingle<{ whatsapp: string | null; agency_logo: string | null; agency_name: string | null; telegram_chat_id: number | null }>(),
    offersSince(supabase.from('offers').select(OFFER_COLUMNS).in('agency_id', mgr ? [mgr] : allIds), period)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(OFFER_LIST_LIMIT),
    supabase.from('reminders').select('id, text, kind, due_at, client_id, clients(full_name, phone)')
      .eq('manager_id', me.userId).lte('due_at', new Date().toISOString()).is('done_at', null)
      .order('due_at', { ascending: true }).limit(10),
    // For the assign dialog: who holds how many cards, how many not opened yet
    hasTeam
      ? supabase.from('clients').select('assigned_manager_id, is_new_assignment').eq('agency_owner_id', me.userId).limit(5000)
      : Promise.resolve({ data: [] }),
    supabase.from('agency_members').select('id', { count: 'exact', head: true }).eq('owner_id', me.userId),
    agencyHasFeature(me.userId, 'alternativeOffer'),
    // Onboarding: has the agency ever sent an offer (independent of the period filter)
    supabase.from('offers').select('id', { count: 'exact', head: true }).in('agency_id', allIds),
  ]);

  const allOffers = (offersData ?? []) as OfferRow[];

  const load: Record<string, { clients: number; unopened: number }> = {};
  for (const t of team) load[t.id] = { clients: 0, unopened: 0 };
  let unassigned = 0;
  for (const c of (clientLoad ?? []) as { assigned_manager_id: string | null; is_new_assignment: boolean }[]) {
    if (!c.assigned_manager_id) { unassigned++; continue; }
    const l = load[c.assigned_manager_id]; if (!l) continue;
    l.clients++; if (c.is_new_assignment) l.unopened++;
  }


  const prof = profile;
  const onboarding: OnboardingStep[] = [
    { key: 'profile',  icon: 'building', title: 'Agentlik profilini doldurun', desc: 'Ad və WhatsApp nömrəsi müştərinin gördüyü təklif səhifəsində göstərilir.', href: '/dashboard/settings', cta: 'Profil',     done: !!(prof?.agency_name && prof?.whatsapp) },
    { key: 'logo',     icon: 'image',    title: 'Loqonu yükləyin',             desc: 'Hər təklif agentliyinizin brendi ilə açılsın.',                                 href: '/dashboard/settings', cta: 'Yüklə',      done: !!prof?.agency_logo },
    { key: 'offer',    icon: 'file',     title: 'İlk təklifi göndərin',         desc: 'Kataloqdan otel seçin, linki müştəriyə WhatsApp-la göndərin.',                  href: '/create',             cta: 'Yarat',      done: (everOffers ?? 0) > 0 },
    { key: 'team',     icon: 'users',    title: 'Menecerləri dəvət edin',       desc: 'Müştəriləri menecerlərə təyin edin, hamısının nəticəsi bir paneldə görünsün.',  href: '/dashboard/team',     cta: 'Dəvət et',   done: (memberCount ?? 0) > 0 },
    { key: 'telegram', icon: 'send',     title: 'Telegram bildirişlərini qoşun', desc: 'Müştəri təklifi açanda telefonunuza dərhal mesaj gəlsin.',                    href: '/dashboard/settings', cta: 'Qoş',        done: !!prof?.telegram_chat_id },
  ];

  const assignTeam = team.map(t => ({
    id: t.id,
    name: nameOf[t.id],
    clients: load[t.id]?.clients ?? 0,
    unopened: load[t.id]?.unopened ?? 0,
  }));

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PageTitle
        title="Təkliflər"
        subtitle={hasTeam ? `${me.agencyName} · bütün komandanın işi` : 'Göndərdiyiniz təkliflər və müştərilərin reaksiyası'}
        actions={hasTeam ? (
          <div className="flex items-center gap-3">
            {unassigned > 0 && (
              <Link href="/dashboard/clients?m=none" className="text-xs text-brand-700 hover:underline whitespace-nowrap">
                {unassigned} təyin olunmayıb
              </Link>
            )}
            <AssignClient team={assignTeam} />
          </div>
        ) : undefined}
      />

      <Onboarding steps={onboarding} userId={me.userId} />

      <TodayReminders reminders={(remindersData ?? []) as unknown as Parameters<typeof TodayReminders>[0]['reminders']} />

      <OffersBoard
        title="Son təkliflər"
        period={period}
        limitHit={allOffers.length >= OFFER_LIST_LIMIT}
        offers={allOffers.map(o => toBoard(o, hasTeam && !mgr ? nameOf[o.created_by ?? o.agency_id] ?? null : null))}
        siteUrl={siteUrl}
        waNumber={(profile?.whatsapp ?? '').replace(/\D/g, '')}
        canAltOffer={canAltOffer}
        initialStatus={status}
        team={hasTeam ? team.map(t => ({ id: t.id, name: nameOf[t.id] })) : undefined}
        manager={mgr}
      />
    </main>
  );
}
