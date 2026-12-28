import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { linkPendingInvite } from '@/lib/role';
import {
  PLANS,
  getEffectivePlan,
  DEFAULT_PLAN_DATA,
} from '@/lib/planConfig';
import UpgradeSection from '@/app/components/UpgradeSection';
import { getAgencyPlan } from '@/lib/plan-server';
import Icon from '@/app/components/Icon';
import InfoTip from '@/app/components/InfoTip';
import { PageTitle } from '@/app/components/AppHeader';
import {
  type AOffer, kpis as calcKpis, losses as calcLosses, byDestination, bySource, byPriceBand,
  topHotels, viewTiming, insights as calcInsights, delta,
  byLeadTime, medianLeadDays, byDepartureMonth, tripStart, leadDays, offerPriceAzn, salesValue, clientStats, salesDriver, type HistoryOffer,
} from '@/lib/analytics';
import { chunks, fetchAll } from '@/lib/fetch-all';
import { countChangeSignificant, rateChangeSignificant } from '@/lib/stats';

// ─── Period helpers ───────────────────────────────────────────────────────────
const PERIODS = [
  { key: '7',   label: '7 gün' },
  { key: '30',  label: '30 gün' },
  { key: '90',  label: '90 gün' },
  { key: '365', label: '1 il' },
  { key: 'all', label: 'Hamısı' },
] as const;

type PeriodKey = typeof PERIODS[number]['key'];
const DAY = 86_400_000;

// ─── Shared Bar ───────────────────────────────────────────────────────────────
function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(pct, 2)}%` }} />
    </div>
  );
}

const money = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('az-AZ')} ₼`);
const pctOf = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

// ─── Page ─────────────────────────────────────────────────────────────────────
export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; view?: string }>;
}) {
  const { supabase, user } = await getAuth();
  if (!user) redirect('/login');
  await linkPendingInvite();

  const { period: rawPeriod, view: rawView } = await searchParams;
  // One screen, one job: the detailed reports are split into three views
  const VIEWS = [
    { key: 'summary',  label: 'Ümumi' },
    { key: 'channels', label: 'Kanallar və istiqamətlər' },
    { key: 'hotels',   label: 'Otellər, gəlir və müştərilər' },
    { key: 'season',   label: 'Mövsüm və rezerv vaxtı' },
  ] as const;
  const view = (VIEWS.find(v => v.key === rawView)?.key ?? 'summary') as typeof VIEWS[number]['key'];
  const period: PeriodKey = (PERIODS.find(p => p.key === rawPeriod)?.key ?? '30') as PeriodKey;
  const days = period === 'all' ? null : parseInt(period);

  // ── Plan + team ────────────────────────────────────────────────────────────
  const [{ planData: profileData }, { data: members }, { data: membership }] = await Promise.all([
    getAgencyPlan(user.id),  // the agency's (owner's) plan, also for managers
    supabase.from('agency_members').select('member_user_id').eq('owner_id', user.id).eq('status', 'active'),
    supabase.from('agency_members').select('id').eq('member_user_id', user.id).eq('status', 'active').maybeSingle(),
  ]);

  const effectiveTier    = getEffectivePlan(profileData ?? DEFAULT_PLAN_DATA);
  const hasFullAnalytics = PLANS[effectiveTier].features.fullAnalytics;
  // The owner sees the whole agency; a manager sees their own offers.
  const ids = membership
    ? [user.id]
    : [user.id, ...((members ?? []).map(m => m.member_user_id).filter(Boolean) as string[])];

  // ── Fetch: this period + the one before it (for the comparison) ───────────
  const now = Date.now();
  const curStart  = days ? now - days * DAY : null;
  const prevStart = days ? now - 2 * days * DAY : null;
  const all = await fetchAll<AOffer>((from, to) => {
    let query = supabase
      .from('offers')
      .select('id, agency_id, client_id, client_name, destination, views_count, status, customer_response, created_at, last_viewed_at, hotels, selected_hotel, expires_at, parent_offer_id, date_range, passengers')
      .in('agency_id', ids);
    if (prevStart) query = query.gte('created_at', new Date(prevStart).toISOString());
    return query.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
  });
  const rows = curStart ? all.filter(o => new Date(o.created_at).getTime() >= curStart) : all;
  const prev = curStart && prevStart ? all.filter(o => { const t = new Date(o.created_at).getTime(); return t >= prevStart && t < curStart; }) : [];

  // client sources for the channel breakdown
  const clientIds = [...new Set(rows.map(o => o.client_id).filter(Boolean) as string[])];
  const sourceMap = new Map<string, string>();
  if (hasFullAnalytics && clientIds.length) {
    const cl = (await Promise.all(chunks(clientIds).map(async part =>
      (await supabase.from('clients').select('id, source').in('id', part)).data ?? []))).flat();
    for (const c of cl) sourceMap.set(c.id as string, (c.source as string) ?? 'unknown');
  }

  // Every offer of this period's clients (any date): new vs returning, repeat buyers
  let history: HistoryOffer[] = [];
  if (hasFullAnalytics && view === 'hotels' && clientIds.length) {
    history = (await Promise.all(chunks(clientIds).map(part => fetchAll<HistoryOffer>((from, to) =>
      supabase.from('offers').select('client_id, status, created_at')
        .in('agency_id', ids).in('client_id', part).order('id').range(from, to))))).flat();
  }

  // ── Numbers ────────────────────────────────────────────────────────────────
  const k      = calcKpis(rows);
  const kPrev  = calcKpis(prev);
  const showDelta = !!days && prev.length > 0;
  const lossList  = calcLosses(rows);
  const unsold    = rows.length - k.sold;
  const dests     = byDestination(rows);
  const sources   = bySource(rows, id => (id ? sourceMap.get(id) ?? 'unknown' : 'unknown'));
  const bands     = byPriceBand(rows);
  const hotels    = topHotels(rows);
  const timing    = viewTiming(rows);
  const SYM: Record<string, string> = { AZN: '₼', USD: '$', EUR: '€' };
  const values    = salesValue(rows);
  const valuesPrev = salesValue(prev);
  const cstats    = clientStats(rows, history, curStart);
  const fmtDay    = (iso: string) => new Date(iso).toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Baku' });

  // The most urgent group of unsold offers, as counted above (count, amount, link to the list)
  const money2 = (pick: (v: typeof values[number]) => number) =>
    values.filter(v => pick(v) > 0).map(v => `${pick(v).toLocaleString('az-AZ')} ${SYM[v.currency] ?? v.currency}`).join(' · ');
  const sumOf = (f: (v: typeof values[number]) => number) => values.reduce((a, v) => a + f(v), 0);
  const nExpiring = sumOf(v => v.expiringCount), nPriceHigh = sumOf(v => v.priceHighCount), nOpen = sumOf(v => v.openCount);
  const attention =
    nExpiring  > 0 ? { text: `Müddəti 3 gün ərzində bitən açıq təkliflər: ${nExpiring} · ${money2(v => v.expiringTotal)}`, href: `/dashboard?s=open&p=${period}` }
  : nPriceHigh > 0 ? { text: `“Qiymət yüksəkdir” cavabı verilmiş təkliflər: ${nPriceHigh} · ${money2(v => v.priceHighTotal)}`, href: `/dashboard?s=price_high&p=${period}` }
  : nOpen      > 0 ? { text: `Cavab gözləyən açıq təkliflər: ${nOpen} · ${money2(v => v.openTotal)}`, href: `/dashboard?s=open&p=${period}` }
  : null;

  // Repeat buyers' share, in the currency with the largest volume (AZN first)
  const mainCur = Object.keys(cstats.soldValue).sort((a, b) => (a === 'AZN' ? -1 : b === 'AZN' ? 1 : cstats.soldValue[b] - cstats.soldValue[a]))[0];
  const tips      = calcInsights({ sources, dests, bands, timing, losses: lossList, k });
  const timingMax = Math.max(1, ...timing.parts.map(p => p.count));
  const leadRows  = byLeadTime(rows);
  const leadMed   = medianLeadDays(rows);
  const months    = byDepartureMonth(rows);
  const monthMax  = Math.max(1, ...months.map(m => m.sent));
  const dmy = (t: number) => new Date(t).toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Baku' });
  const prevRange = prevStart && curStart ? `${dmy(prevStart)} – ${dmy(curStart - DAY)}` : '';
  const datedCount = rows.filter(o => leadDays(o) != null).length;
  const noAznPrice = rows.filter(o => offerPriceAzn(o) == null).length;
  const hoursLeft  = (o: AOffer) => Math.max(1, Math.round(((o.expires_at ? new Date(o.expires_at).getTime() : 0) - Date.now()) / 3_600_000));
  const undated   = rows.filter(o => !tripStart(o.date_range, o.created_at)).length;
  const dayMax    = Math.max(1, ...timing.days.map(d => d.count));


  // ── Attention Required / Hot Leads ────────────────────────────────────────
  const nowDate = new Date();

  // Viewed 3+ times, no response, not closed
  // Each offer appears once, under its most urgent reason (expiring → hot → price → unseen)
  const DAY_MS     = 86_400_000;
  const isOpen     = (o: AOffer) => o.status !== 'selected' && o.customer_response !== 'not_interested';
  const expiresIn  = (o: AOffer) => (o.expires_at ? new Date(o.expires_at).getTime() - nowDate.getTime() : Infinity);
  const shown      = new Set<string>();
  const take       = (list: AOffer[]) => list.filter(o => (shown.has(o.id) ? false : (shown.add(o.id), true)));
  const hasAlt     = new Set(rows.map(o => o.parent_offer_id).filter(Boolean) as string[]);

  // Viewed, no decision, expires within 24h
  const expiringOffers = take(rows.filter(o =>
    isOpen(o) && (o.views_count ?? 0) > 0 && expiresIn(o) > 0 && expiresIn(o) < DAY_MS && o.customer_response == null));
  // Opened 3+ times, no answer yet
  const hotLeads = take(rows.filter(o =>
    isOpen(o) && (o.views_count ?? 0) >= 3 && o.customer_response == null && expiresIn(o) > 0));
  // "Price is high" and no cheaper alternative sent yet
  const priceHighOffers = take(rows.filter(o =>
    o.customer_response === 'price_high' && !hasAlt.has(o.id) && expiresIn(o) > 0));
  // Never opened and expires within 24h
  const neverViewedExpiring = take(rows.filter(o =>
    isOpen(o) && (o.views_count ?? 0) === 0 && expiresIn(o) > 0 && expiresIn(o) < DAY_MS));

  const attentionCount =
    hotLeads.length + priceHighOffers.length + expiringOffers.length + neverViewedExpiring.length;

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-16 space-y-6">
      <PageTitle
        title="Analitika"
        subtitle={membership ? 'Sizin təklifləriniz üzrə satış nəticələri' : `Agentlik üzrə satış nəticələri${ids.length > 1 ? ` · ${ids.length} nəfərlik komanda` : ''}`}
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 max-w-full overflow-x-auto scrollbar-hide">
            {PERIODS.map(p => (
              <Link
                key={p.key}
                href={`/dashboard/analytics?period=${p.key}${view !== 'summary' ? `&view=${view}` : ''}`}
                className={`px-2.5 sm:px-3 h-8 inline-flex items-center rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  period === p.key ? 'bg-ink text-white' : 'text-slate-600 hover:text-ink'
                }`}
              >
                {p.label}
              </Link>
            ))}
          </div>
        }
      />

      {/* ── KPI cards ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Göndərilən təklif" value={k.sent} sub={showDelta ? `əvvəlki dövr: ${kPrev.sent}` : 'ədəd'}
          d={showDelta ? delta(k.sent, kPrev.sent) : undefined} sig={countChangeSignificant(k.sent, kPrev.sent)} />
        <KpiCard label="Baxılıb" info="Müştərinin ən azı bir dəfə açdığı təkliflər." value={`${k.viewedPct}%`} sub={`${k.viewed} təklif açılıb`}
          d={showDelta ? delta(k.viewedPct, kPrev.viewedPct) : undefined} sig={rateChangeSignificant(k.viewed, k.sent, kPrev.viewed, kPrev.sent)} />
        <KpiCard label="Satış (otel seçilib)" info={`Müştəri təklifdə otel seçəndə təklif satılmış sayılır. ${'Göndərilən təkliflərin neçə faizi satılıb. Məsələn, 10 təklifdən 3-ü satılıbsa — 30%.'}`} value={k.sold} sub={`təkliflərin ${k.conversion}%-i satılıb`}
          d={showDelta ? delta(k.sold, kPrev.sold) : undefined} sig={countChangeSignificant(k.sold, kPrev.sold)} accent />
        <KpiCard label="Orta qiymət, nəfər" info="Satılan təkliflərdə seçilən otelin bir nəfər üçün orta qiyməti. Yalnız AZN ilə olan qiymətlər daxildir." value={money(k.avgDeal)} sub="satılan turlarda, AZN"
          d={showDelta && k.avgDeal != null && kPrev.avgDeal != null ? delta(k.avgDeal, kPrev.avgDeal) : undefined} sig={false} />
      </div>
      {showDelta && (
        <p className="-mt-3 text-xs text-slate-500">
          Kartlardakı dəyişmə əvvəlki {days} günə görədir: {prevRange}.
        </p>
      )}

      {hasFullAnalytics && (
        <nav className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0" aria-label="Hesabat bölmələri">
          {VIEWS.map(v => (
            <Link
              key={v.key}
              href={`/dashboard/analytics?period=${period}${v.key !== 'summary' ? `&view=${v.key}` : ''}`}
              className={`chip ${view === v.key ? 'chip-active' : ''}`}
            >
              {v.label}
            </Link>
          ))}
        </nav>
      )}

      {/* ── Findings ──────────────────────────────────────────────────── */}
      {hasFullAnalytics && view === 'summary' && tips.length === 0 && k.sent > 0 && (
        <section className="card px-5 py-4 flex items-start gap-3">
          <Icon name="info" className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-slate-600">
            Bu dövrdə {k.sent} təklif və {k.sold} satış var. Kanal, istiqamət və qiymət qruplarını müqayisə etmək üçün hər qrupda ən azı 3 təklif olmalıdır.
          </p>
        </section>
      )}

      {hasFullAnalytics && view === 'summary' && tips.length > 0 && (
        <section className="card px-5 py-4">
          <div className="flex items-center gap-2 mb-2.5">
            <Icon name="zap" className="w-4 h-4 text-brand-700" />
            <h2 className="card-title">Bu dövr üçün nəticələr</h2>
            <InfoTip label="Nəticələr: izah" text="Hər bənd seçilmiş dövrün təklif və satış saylarından hesablanır. “Fərq etibarlıdır” — say kifayət qədərdir və fərq təsadüfi deyil. “Fərq hələ etibarlı deyil” — fərq görünür, amma təklif azdır, nəticə dəyişə bilər." />
          </div>
          <ul className="space-y-1.5">
            {tips.slice(0, 3).map(t => (
              <li key={t} className="flex gap-2.5 text-sm text-slate-700 leading-relaxed">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-600 mt-2 flex-shrink-0" />{t}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Attention Required ────────────────────────────────────────── */}
      {attentionCount === 0 && view === 'summary' && k.sent > 0 && (
        <section className="card-lg px-5 py-4 flex items-center gap-3 text-sm text-slate-600">
          <Icon name="checkCircle" className="w-4 h-4 text-success flex-shrink-0" />
          Bu dövr üçün təcili diqqət tələb edən təklif yoxdur.
        </section>
      )}

      {attentionCount > 0 && view === 'summary' && (
        <Card
          title="Diqqət tələb edir"
          subtitle="Satılmamış və müddəti bitməmiş təkliflər"
          badge={attentionCount}
          flush
        >
          <ul className="divide-y divide-slate-100">
            {hotLeads.map(o => (
              <AttentionItem key={`hot-${o.id}`} id={o.id} icon="flame"
                label={`${o.destination}${o.client_name ? ` — ${o.client_name}` : ''}`}
                note={`${o.views_count} dəfə baxılıb · cavab yoxdur`} />
            ))}
            {priceHighOffers.map(o => (
              <AttentionItem key={`ph-${o.id}`} id={o.id} icon="tag"
                label={`${o.destination}${o.client_name ? ` — ${o.client_name}` : ''}`}
                note="“Qiymət yüksəkdir” deyib · alternativ göndərilməyib"
                actionHref={`/create?from=${o.id}&alt=1`} actionLabel="Alternativ" />
            ))}
            {expiringOffers.map(o => (
              <AttentionItem key={`exp-${o.id}`} id={o.id} icon="clock" danger
                label={`${o.destination}${o.client_name ? ` — ${o.client_name}` : ''}`}
                note={`Baxılıb, cavab yoxdur · ${hoursLeft(o)} saata bitir`} />
            ))}
            {neverViewedExpiring.map(o => (
              <AttentionItem key={`nv-${o.id}`} id={o.id} icon="inbox"
                label={`${o.destination}${o.client_name ? ` — ${o.client_name}` : ''}`}
                note={`Açılmayıb · ${hoursLeft(o)} saata bitir`} />
            ))}
          </ul>
        </Card>
      )}

      {hasFullAnalytics && view === 'summary' && (
        <>
          <div className="grid lg:grid-cols-2 gap-6">
            {/* ── Funnel ───────────────────────────────────────────────── */}
            <Card title="Təklifdən satışa" subtitle="Hər mərhələyə çatan təklif sayı" info="Faiz göndərilən bütün təkliflərə görədir. “Cavab verib” — müştəri təklifdə cavab düyməsini basıb və ya otel seçib. “Satış” — müştəri otel seçib.">
              {k.sent === 0 ? <Empty /> : (
                <div className="space-y-4">
                  <FunnelStep step={1} label="Göndərilib"            count={k.sent}      total={k.sent} />
                  <FunnelStep step={2} label="Baxılıb"               count={k.viewed}    total={k.sent} />
                  <FunnelStep step={3} label="Cavab verib və ya otel seçib" count={k.responded} total={k.sent} />
                  <FunnelStep step={4} label="Satış (otel seçilib)"  count={k.sold}      total={k.sent} strong />
                  {k.medianHoursToView != null && (
                    <p className="text-xs text-slate-500 pt-1">
                      Göndərildikdən son baxışa qədər orta vaxt: <span className="font-medium text-ink">{k.medianHoursToView < 1 ? '1 saatdan az' : `${k.medianHoursToView} saat`}</span> · {k.viewed} açılmış təklif üzrə{' '}
                      <InfoTip label="Orta vaxt: izah" text="Median: təkliflərin yarısı bu vaxtdan tez, yarısı gec açılıb. Bir neçə çox gec baxış nəticəni pozmur." />
                    </p>
                  )}
                </div>
              )}
            </Card>

            {/* ── Where sales are lost ─────────────────────────────────── */}
            <Card title="Satış harada itir?" subtitle={`Satılmayan ${unsold} təklifin səbəbi`} info={`${k.sent} göndərilən təklifdən ${k.sold}-i satılıb, ${unsold}-i satılmayıb. Hər satılmayan təklif yalnız bir səbəbdə sayılır, ona görə cəm ${unsold}-ə bərabərdir. “Aktiv” — müddəti hələ bitməyib, müştəri hələ seçə bilər.`}>
              {unsold === 0 ? <Empty text="Bu dövrdə itirilmiş təklif yoxdur." /> : (
                <div className="space-y-4">
                  {lossList.map(l => (
                    <div key={l.key}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm text-slate-700 min-w-0">{l.label}</span>
                        <span className="text-sm font-medium text-ink tnum whitespace-nowrap">{l.count} <span className="text-xs text-slate-400 font-normal">· {pctOf(l.count, unsold)}%</span></span>
                      </div>
                      <Bar pct={pctOf(l.count, unsold)} color={l.key === 'silent' ? 'bg-brand-600' : 'bg-slate-400'} />
                      {l.count > 0 && <p className="text-xs text-slate-500 mt-1 tnum">{l.active} aktiv · {l.expired} müddəti bitib</p>}
                    </div>
                  ))}
                  <p className="pt-3 border-t border-slate-100 flex justify-between text-sm">
                    <span className="text-slate-500">Cəmi</span>
                    <span className="font-medium text-ink tnum">{lossList.reduce((t, l) => t + l.count, 0)}</span>
                  </p>
                </div>
              )}
            </Card>
          </div>

        </>
      )}

      {hasFullAnalytics && view === 'channels' && (
        <>
          {/* ── Channels ─────────────────────────────────────────────────── */}
          <Card title="Müraciət kanalları" subtitle="Müştərinin gəldiyi kanal üzrə təklif və satışlar" info="Kanal müştəri kartında seçilən mənbədir. Mənbəsi yazılmayan müştərilər “Bilinmir” sətrindədir." flush>
            {sources.length === 0 ? <div className="p-5"><Empty /></div> : (
              <GroupTable rows={sources} firstCol="Kanal" />
            )}
            {sources.some(s => s.key === 'unknown') && (
              <p className="px-5 py-3 text-xs text-slate-500 border-t border-slate-100">
                “Qeyd olunmayıb” — müştəri kartında kanal seçilməyib. Kanalı seçdikcə bu cədvəl dəqiqləşir.
              </p>
            )}
          </Card>

          {/* ── Destinations ─────────────────────────────────────────────── */}
          <Card title="İstiqamətlər" subtitle="İstiqamət üzrə təklif və satışlar" flush>
            {dests.length === 0 ? <div className="p-5"><Empty /></div> : <GroupTable rows={dests.slice(0, 10)} firstCol="İstiqamət" showPrice />}
          </Card>

          <div>
            {/* ── Price bands ──────────────────────────────────────────── */}
            <Card title="Qiymət aralıqları" subtitle="Bir nəfər üçün qiymət, AZN" info="Satılan təkliflərdə seçilən otelin qiyməti, digərlərində təklifdəki ən ucuz otelin qiyməti götürülür. Qiyməti başqa valyutada olan təkliflər daxil deyil.">
              {bands.every(b => b.sent === 0) ? <Empty /> : (
                <div className="space-y-4">
                  {bands.map(b => (
                    <div key={b.key}>
                      <div className="flex flex-wrap items-center justify-between mb-1 gap-x-3 gap-y-0.5">
                        <span className="text-sm text-slate-700">{b.label}</span>
                        <span className="text-xs text-slate-500 tnum">
                          {b.sent} təklif · <span className="font-medium text-ink">{b.sold} satış ({b.conversion}%)</span>
                          {b.priceHigh > 0 && <> · {b.priceHigh} “qiymət yüksəkdir” ({pctOf(b.priceHigh, b.sent)}%)</>}
                        </span>
                      </div>
                      <Bar pct={b.conversion} color="bg-brand-600" />
                    </div>
                  ))}
                  {noAznPrice > 0 && (
                    <p className="text-xs text-slate-500">{noAznPrice} təklifdə AZN qiyməti yoxdur, bu bölgüyə daxil deyil.</p>
                  )}
                </div>
              )}
            </Card>

          </div>
        </>
      )}

      {hasFullAnalytics && view === 'hotels' && (
        <>
          <div>
            {/* ── When clients look ────────────────────────────────────── */}
            <Card title="Müştərilər nə vaxt baxır?" subtitle="Təkliflərin son açıldığı saat və həftə günü (Bakı vaxtı)">
              {timing.parts.every(p => p.count === 0) ? <Empty /> : (
                <div className="space-y-5">
                  <div className="grid grid-cols-4 gap-2">
                    {timing.parts.map(p => (
                      <div key={p.key} className="text-center">
                        <div className="h-24 flex items-end justify-center">
                          <div className={`w-9 rounded-t-md ${p.count === timingMax ? 'bg-brand-600' : 'bg-slate-300'}`} style={{ height: `${Math.max(6, (p.count / timingMax) * 100)}%` }} />
                        </div>
                        <p className="text-xs font-medium text-ink mt-2">{p.label}</p>
                        <p className="text-[11px] text-slate-500">{p.range} · {p.count}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-end gap-1.5">
                    {timing.days.map(d => (
                      <div key={d.label} className="flex-1 text-center">
                        <div className="h-10 flex items-end"><div className={`w-full rounded-sm ${d.count === dayMax ? 'bg-brand-600' : 'bg-slate-200'}`} style={{ height: `${Math.max(8, (d.count / dayMax) * 100)}%` }} /></div>
                        <p className="text-[11px] text-slate-500 mt-1">{d.label}</p>
                        <p className="text-[11px] text-ink tnum">{d.count}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>

          <div>
            {/* ── Hotels ───────────────────────────────────────────────── */}
            <Card title="Otellər" subtitle="Neçə dəfə təklif olunub və neçə dəfə seçilib" flush>
              {hotels.length === 0 ? <div className="p-5"><Empty /></div> : (
                <ul className="divide-y divide-slate-100">
                  {hotels.map(h => (
                    <li key={h.name} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-ink truncate">{h.name}</p>
                        <p className="text-xs text-slate-500">{h.offered} dəfə təklif olunub</p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-semibold text-ink">{h.chosen} seçim</p>
                        <p className="text-xs text-slate-500">{h.rate}%</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

          </div>

          {/* ── Sales value ──────────────────────────────────────────── */}
          <Card title="Satışın dəyəri" subtitle="Satılan və açıq təkliflərin məbləği" info="Satılan təklifdə seçilən otelin, digərlərində ən ucuz otelin qiyməti götürülür. Nəfər başına qiymət böyüklərin sayına vurulur, paket qiyməti olduğu kimi qalır. Hər valyuta ayrıca hesablanır.">
            {values.length === 0 ? <Empty text="Bu dövrdə qiyməti yazılmış təklif yoxdur." /> : (
              <div className="space-y-6">
                {values.map(v => {
                  const p = valuesPrev.find(x => x.currency === v.currency);
                  const d = showDelta && p && p.soldTotal > 0 ? delta(v.soldTotal, p.soldTotal) : null;
                  const why = d ? salesDriver({ sent: k.sent, sold: v.soldCount, total: v.soldTotal }, { sent: kPrev.sent, sold: p!.soldCount, total: p!.soldTotal }) : null;
                  const whyText = why ? `${why.label}: ${why.key === 'conversion' ? `${why.from}% → ${why.to}%` : why.key === 'avg' ? `${why.from.toLocaleString('az-AZ')} → ${why.to.toLocaleString('az-AZ')} ${SYM[v.currency] ?? v.currency}` : `${why.from} → ${why.to}`}` : undefined;
                  const sym = SYM[v.currency] ?? v.currency;
                  const fmt = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('az-AZ')} ${sym}`);
                  return (
                    <div key={v.currency}>
                      {values.length > 1 && <p className="section-title mb-2">{v.currency}</p>}
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <ValueTile label="Satış həcmi" value={fmt(v.soldTotal)} sub={v.soldCount ? `${v.soldCount} satış` : 'satış qeydə alınmayıb'} tone="success"
                          extra={d != null ? `${d > 0 ? '+' : ''}${d}% əvvəlki dövrə görə` : undefined}
                          extraTone={d != null ? (d >= 0 ? 'success' : 'danger') : undefined} hint={whyText} />
                        <ValueTile label="Orta satış" value={fmt(v.avgDeal)} sub={v.soldCount ? `${v.soldCount} satışın ortası` : '—'} />
                        <ValueTile label="Ən böyük satış" value={fmt(v.maxDeal)} sub={v.soldCount ? 'bir sifariş' : '—'} />
                        <ValueTile label="Açıq təkliflər" value={fmt(v.openTotal)} sub={`${v.openCount} təklif · satılmayıb, müddəti bitməyib`} tone="info"
                          hint={v.expiringCount > 0 ? `${v.expiringCount}-nin müddəti 3 gün ərzində bitir · ${fmt(v.expiringTotal)}` : undefined}
                          href={v.openCount > 0 ? `/dashboard?s=open&p=${period}` : undefined} hrefLabel="Siyahıya bax" />
                      </div>
                      {(v.priceHighCount > 0 || v.lostCount > 0) && (
                        <div className="mt-3 grid sm:grid-cols-2 gap-3">
                          <div className="rounded-lg border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <div>
                              <p className="text-sm text-ink">“Qiymət yüksəkdir” deyənlər</p>
                              <p className="text-xs text-slate-500">{v.priceHighCount} təklif · satılmayıb, müddəti bitməyib</p>
                              {v.priceHighCount > 0 && (
                                <Link href={`/dashboard?s=price_high&p=${period}`} className="text-xs font-medium text-brand-600 hover:underline">Siyahıya bax →</Link>
                              )}
                            </div>
                            <p className="text-base font-semibold text-warning tnum whitespace-nowrap">{fmt(v.priceHighTotal)}</p>
                          </div>
                          <div className="rounded-lg border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <div>
                              <p className="text-sm text-ink">İtirilən</p>
                              <p className="text-xs text-slate-500">{v.notInterestedCount} maraqlanmır · {v.expiredCount} müddəti bitib</p>
                            </div>
                            <p className="text-base font-semibold text-slate-500 tnum whitespace-nowrap">{fmt(v.lostTotal)}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {attention && (
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-brand-50 px-4 py-3 text-sm text-ink">
                    <p className="flex items-start gap-2 min-w-0">
                      <Icon name="alert" className="w-4 h-4 text-brand-600 mt-0.5 flex-shrink-0" />
                      <span className="tnum">{attention.text}</span>
                    </p>
                    <Link href={attention.href} className="text-xs font-medium text-brand-600 hover:underline whitespace-nowrap">Siyahıya bax →</Link>
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* ── Clients ──────────────────────────────────────────────── */}
          <div className="grid lg:grid-cols-2 gap-6">
            <Card title="Müştərilər" subtitle={days ? 'Yeni və əvvəllər müraciət etmiş müştərilər' : 'Bütün dövr üzrə'}>
              {cstats.clients === 0 ? <Empty /> : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <ValueTile label="Müştəri" value={String(cstats.clients)} sub="təklif alıb" />
                    <ValueTile label="Alıb" value={String(cstats.newSold + cstats.returningSold)} sub={`${cstats.clients} müştərinin ${pctOf(cstats.newSold + cstats.returningSold, cstats.clients)}%-i`} tone="success" />
                    <ValueTile label="Təkrar alan" value={String(cstats.repeatBuyers)} sub="ən azı 2 dəfə alıb" />
                  </div>
                  {days && (
                    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                      <li className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-sm">
                        <span className="text-slate-700">Yeni müştərilər</span>
                        <span className="tnum text-slate-500"><span className="font-semibold text-ink">{cstats.newClients}</span> müştəri · {cstats.newSold} alıb · <span className="font-semibold text-ink">{pctOf(cstats.newSold, cstats.newClients)}%</span></span>
                      </li>
                      <li className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-sm">
                        <span className="text-slate-700">Qayıdan müştərilər</span>
                        <span className="tnum text-slate-500"><span className="font-semibold text-ink">{cstats.returning}</span> müştəri · {cstats.returningSold} alıb · <span className="font-semibold text-ink">{cstats.returning ? `${pctOf(cstats.returningSold, cstats.returning)}%` : '—'}</span></span>
                      </li>
                    </ul>
                  )}
                  <p className="text-xs text-slate-600 pt-1">
                    {cstats.soldOffers === 0
                      ? 'Bu dövrdə satış qeydə alınmayıb.'
                      : cstats.repeatBuyers === 0
                        ? 'Bu dövrdə təkrar alış qeydə alınmayıb.'
                        : `Təkrar alan ${cstats.repeatBuyers} müştəri: ${cstats.soldOffers} satışdan ${cstats.repeatSales}-i (${pctOf(cstats.repeatSales, cstats.soldOffers)}%)${mainCur ? `, satış həcminin ${pctOf(cstats.repeatValue[mainCur] ?? 0, cstats.soldValue[mainCur])}%-i (${(cstats.repeatValue[mainCur] ?? 0).toLocaleString('az-AZ')} ${SYM[mainCur] ?? mainCur})` : ''}.`}
                  </p>
                </div>
              )}
            </Card>

            <Card title="Ən çox alan müştərilər" subtitle="Bu dövrdəki satışlara görə" flush>
              {cstats.top.length === 0 ? <div className="p-5"><Empty text="Bu dövrdə satış qeydə alınmayıb." /></div> : (
                <ul className="divide-y divide-slate-100">
                  {cstats.top.map(c => (
                    <li key={c.key} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        {c.key.startsWith('name:') ? (
                          <p className="text-sm text-ink truncate">{c.name}</p>
                        ) : (
                          <Link href={`/dashboard/clients/${c.key}`} className="text-sm text-ink hover:text-brand-600 truncate block">{c.name}</Link>
                        )}
                        <p className="text-xs text-slate-500 truncate">
                          {c.deals} satış · son: {fmtDay(c.lastSale)}{c.destination ? ` · ${c.destination}` : ''}
                        </p>
                      </div>
                      <p className="text-sm font-semibold text-ink tnum text-right">
                        {c.totals.map(t => `${t.value.toLocaleString('az-AZ')} ${SYM[t.currency] ?? t.currency}`).join(' · ') || '—'}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      {hasFullAnalytics && view === 'season' && (
        <>
          <Card
            title="Müştərilər səfərdən nə qədər əvvəl müraciət edir?"
            subtitle={leadMed != null
              ? `Orta vaxt: ${leadMed} gün · səfər tarixi yazılmış ${datedCount} təklif üzrə`
              : 'Təklif göndərildiyi gündən səfərin başlanmasına qədər'}
            info="Təklifin göndərildiyi gündən səfərin başladığı günə qədər olan vaxt. Orta vaxt median ilə hesablanır: təkliflərin yarısında bu vaxt daha az, yarısında daha çoxdur. Səfər tarixi yazılmayan təkliflər daxil deyil."
            flush
          >
            {leadRows.every(r => r.sent === 0) ? <div className="p-5"><Empty text="Bu dövrdə səfər tarixi yazılmış təklif yoxdur." /></div> : (
              <GroupTable rows={leadRows} firstCol="Səfərə qədər" showPrice />
            )}
          </Card>

          <Card title="Hansı aylara səfər istəyirlər?" subtitle="Səfərin başladığı ay üzrə təkliflər və satışlar">
            {months.length === 0 ? <Empty text="Bu dövrdə səfər tarixi yazılmış təklif yoxdur." /> : (
              <ul className="space-y-3">
                {months.map(m => (
                  <li key={m.key}>
                    <div className="flex flex-wrap items-center justify-between mb-1 gap-x-3 text-sm">
                      <span className="text-slate-700">{m.label}</span>
                      <span className="tnum text-slate-500 whitespace-nowrap"><span className="font-medium text-ink">{m.sent}</span> təklif · <span className="font-medium text-success">{m.sold}</span> satış{m.sent >= 5 ? ` (${pctOf(m.sold, m.sent)}%)` : ''}</span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden relative">
                      <div className="absolute inset-y-0 left-0 bg-slate-300 rounded-full" style={{ width: `${Math.max(2, (m.sent / monthMax) * 100)}%` }} />
                      <div className="absolute inset-y-0 left-0 bg-success rounded-full" style={{ width: `${m.sold ? Math.max(2, (m.sold / monthMax) * 100) : 0}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {undated > 0 && (
            <p className="text-xs text-slate-500">
              {undated} təklifdə səfər tarixi yazılmayıb, ona görə bu hesabatlara düşməyib.
            </p>
          )}
        </>
      )}

      {/* ── Destinations (basic, every plan) ────────────────────────────── */}
      {!hasFullAnalytics && (
        <Card title="Populyar istiqamətlər" subtitle="Göndərilən təklif sayına görə">
          {dests.length === 0 ? <Empty /> : (
            <ul className="space-y-3">
              {dests.slice(0, 8).map(d => (
                <li key={d.key}>
                  <div className="flex items-center justify-between mb-1"><span className="text-sm text-slate-700">{d.label}</span><span className="text-sm font-medium text-ink">{d.sent}</span></div>
                  <Bar pct={pctOf(d.sent, dests[0].sent)} color="bg-slate-400" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {!hasFullAnalytics && (
        <UpgradeSection
          canUpgrade={!membership}
          items={[
            { icon: 'chart',   title: 'Təklifdən satışa mərhələlər',     desc: 'Satılmayan təkliflərin səbəbi: açılmayıb, cavab yoxdur, “qiymət yüksəkdir”' },
            { icon: 'users',   title: 'Kanallar üzrə satış faizi',          desc: 'Instagram, WhatsApp, tövsiyə — hansı daha çox satır' },
            { icon: 'tag',     title: 'Qiymət və istiqamət analizi',     desc: 'Hansı qiymət aralığı və istiqamət asan satılır' },
            { icon: 'clock',   title: 'Müştəri nə vaxt baxır',          desc: 'Mesajı göndərmək üçün ən doğru saat və gün' },
            { icon: 'bed',     title: 'Ən çox seçilən otellər',         desc: 'Hansı otel təklif edildikdə satılır' },
            { icon: 'calendar', title: 'Mövsüm və rezerv vaxtı',        desc: 'Müştərilər səfərdən nə qədər əvvəl müraciət edir, hansı aylar satılır' },
            { icon: 'zap',     title: 'Avtomatik nəticələr',            desc: 'Rəqəmlərdən çıxan qısa, aydın tövsiyələr' },
          ]}
        />
      )}
    </main>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ValueTile({ label, value, sub, extra, extraTone, hint, href, hrefLabel, tone }: {
  label: string; value: string; sub: string; extra?: string; extraTone?: 'success' | 'danger';
  hint?: string; href?: string; hrefLabel?: string; tone?: 'success' | 'info';
}) {
  const color = tone === 'success' ? 'text-success' : tone === 'info' ? 'text-info' : 'text-ink';
  return (
    <div className="rounded-lg border border-slate-200 px-4 py-3 min-w-0">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg sm:text-xl font-semibold tracking-tight tnum mt-1 truncate ${color}`}>{value}</p>
      <p className="text-xs text-slate-500 mt-0.5">{sub}</p>
      {extra && <p className={`text-xs font-medium mt-1 ${extraTone === 'danger' ? 'text-red-600' : extraTone === 'success' ? 'text-success' : 'text-slate-600'}`}>{extra}</p>}
      {hint && <p className="text-xs text-slate-500 mt-0.5">{hint}</p>}
      {href && <Link href={href} className="inline-block text-xs font-medium text-brand-600 hover:underline mt-1">{hrefLabel ?? 'Bax'} →</Link>}
    </div>
  );
}

function Card({
  title,
  subtitle,
  badge,
  flush,
  info,
  children,
}: {
  title: string;
  subtitle?: string;
  info?: React.ReactNode;
  badge?: number;
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="card">
      <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">{title}{info && <InfoTip text={info} label={`${title}: izah`} />}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {badge !== undefined && <span className="pill pill-neutral">{badge}</span>}
      </div>
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

function Empty({ text = 'Bu dövrdə məlumat yoxdur.' }: { text?: string }) {
  return <p className="text-sm text-slate-500">{text}</p>;
}

function KpiCard({
  label,
  info,
  value,
  sub,
  accent,
  d,
  sig,
}: {
  label: string;
  info?: string;
  value: number | string;
  sub: string;
  accent?: boolean;
  d?: number | null;
  sig?: boolean;
}) {
  return (
    <div className="card px-4 py-4">
      <div className="flex items-start justify-between gap-2">
        <p className="section-title flex items-center gap-1">{label}{info && <InfoTip text={info} label={`${label}: izah`} />}</p>
        {d !== undefined && d !== null && d !== 0 && (
          <span
            className={`text-xs font-medium ${!sig ? 'text-slate-400' : d > 0 ? 'text-brand-700' : 'text-red-600'}`}
            title={sig ? 'Əvvəlki dövrlə müqayisə' : 'Kiçik dəyişiklik'}
          >
            {sig ? '' : '≈ '}{d > 0 ? '+' : ''}{d}%
          </span>
        )}
      </div>
      <p className={`text-2xl font-semibold tracking-tight mt-2 ${accent ? 'text-brand-700' : 'text-ink'}`}>{value}</p>
      <p className="text-xs text-slate-500 mt-0.5">{sub}</p>
    </div>
  );
}

function GroupTable({ rows, firstCol, showPrice }: { rows: import('@/lib/analytics').GroupRow[]; firstCol: string; showPrice?: boolean }) {
  const best = Math.max(...rows.filter(r => r.sent >= 5).map(r => r.conversion), -1);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[520px]">
        <thead>
          <tr className="text-xs text-slate-500 border-b border-slate-100">
            <th className="text-left font-medium px-5 py-2.5">{firstCol}</th>
            <th className="text-right font-medium px-3 py-2.5">Təklif</th>
            <th className="text-right font-medium px-3 py-2.5">Baxılıb</th>
            <th className="text-right font-medium px-3 py-2.5">Satış</th>
            <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">
              <span className="inline-flex items-center gap-1">Satış faizi<InfoTip label="Satış faizi: izah" text={`${'Göndərilən təkliflərin neçə faizi satılıb. Məsələn, 10 təklifdən 3-ü satılıbsa — 30%.'}${rows.some(r => r.sent > 0 && r.sent < 5) ? ' 5-dən az təklifi olan sətirlərdə faiz boz göstərilir, çünki say azdır.' : ''}`} /></span>
            </th>
            {showPrice && <th className="text-right font-medium px-5 py-2.5 whitespace-nowrap">Orta qiymət, nəfər</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map(r => (
            <tr key={r.key}>
              <td className="px-5 py-2.5 text-ink">{r.label}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{r.sent}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{r.sent ? `${Math.round((r.viewed / r.sent) * 100)}%` : '—'}</td>
              <td className="px-3 py-2.5 text-right tabular-nums font-medium text-ink">{r.sold}</td>
              <td className={`px-3 py-2.5 text-right tabular-nums font-semibold ${r.sent < 5 ? 'text-slate-400 font-normal' : r.conversion === best && best > 0 ? 'text-brand-700' : 'text-ink'}`}>
                {r.sent ? `${r.conversion}%` : '—'}
              </td>
              {showPrice && <td className="px-5 py-2.5 text-right tabular-nums text-slate-600">{r.avgPrice != null ? `${r.avgPrice.toLocaleString('az-AZ')} ₼` : '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FunnelStep({
  step,
  label,
  count,
  total,
  strong,
}: {
  step: number;
  label: string;
  count: number;
  total: number;
  strong?: boolean;
}) {
  const p = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className={`flex-shrink-0 w-6 h-6 rounded-full text-[11px] font-semibold flex items-center justify-center ${
        strong ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'
      }`}>
        {step}
      </span>
      <div className="flex-1">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm text-slate-700">{label}</span>
          <span className="text-sm font-medium text-ink">
            {count} <span className="text-xs text-slate-400 font-normal">· {p}%</span>
          </span>
        </div>
        <Bar pct={p} color={strong ? 'bg-brand-600' : 'bg-slate-400'} />
      </div>
    </div>
  );
}

function AttentionItem({
  id,
  icon,
  label,
  note,
  danger,
  actionHref,
  actionLabel,
}: {
  id: string;
  icon: 'flame' | 'tag' | 'clock' | 'inbox';
  label: string;
  note: string;
  danger?: boolean;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <span className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
        danger ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'
      }`}>
        <Icon name={icon} className="w-4 h-4" />
      </span>
      <Link href={`/offer/${id}?preview=1`} target="_blank" className="flex-1 min-w-0 group">
        <p className="text-sm text-ink truncate group-hover:text-brand-700">{label}</p>
        <p className={`text-xs mt-0.5 ${danger ? 'text-red-600' : 'text-slate-500'}`}>{note}</p>
      </Link>
      {actionHref && actionLabel ? (
        <Link href={actionHref} className="btn btn-sm btn-secondary">
          <Icon name="repeat" className="w-3.5 h-3.5" />
          {actionLabel}
        </Link>
      ) : (
        <Icon name="chevron" className="w-4 h-4 text-slate-300 flex-shrink-0" />
      )}
    </li>
  );
}

