import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { SOURCE_LABELS, sourceLabel, type ClientSource } from '@/lib/types';
import { formatPhone } from '@/lib/phone';
import { agencyHasFeature, resolveAgency } from '@/lib/plan-server';
import { getTeam, getTeamLoad, linkPendingInvite } from '@/lib/role';
import ReassignButton from './ReassignButton';
import AssignClient from './AssignClient';
import LiveRefresh from '../LiveRefresh';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';
import FilterSelect from '@/app/components/FilterSelect';
import { personLabel } from '@/lib/people';

interface ClientRow {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  tags: string[];
  source: ClientSource | null;
  is_new_assignment: boolean;
  assigned_at: string | null;
  interest: string | null;
  preferred_destinations: string[];
  budget_min: number | null;
  budget_max: number | null;
  currency: string;
  travelers: { adults: number; children: number };
  assigned_manager_id: string | null;
  assigned_by: string | null;
  created_at: string;
  offers: { count: number }[];
  // Joined (via offers)
  last_viewed_at?: string | null;
  total_views?: number;
  decided?: boolean; // selected a hotel or said "not interested"
  stage?: ClientStage;
}

// Furthest step the client reached with any offer
type ClientStage = 'none' | 'viewed' | 'responded' | 'selected';
const STAGE_RANK: Record<ClientStage, number> = { none: 0, viewed: 1, responded: 2, selected: 3 };
const STATUS_FILTERS: { key: string; label: string }[] = [
  { key: '',          label: 'Hamısı' },
  { key: 'new',       label: 'Yeni' },
  { key: 'viewed',    label: 'Baxılıb' },
  { key: 'responded', label: 'Cavab verib' },
  { key: 'selected',  label: 'Otel seçib' },
];

function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1)  return 'indicə';
  if (mins < 60) return `${mins} dəq əvvəl`;
  const h = Math.floor(mins / 60);
  if (h < 24)    return `${h} saat əvvəl`;
  return `${Math.floor(h / 24)} gün əvvəl`;
}

// "Yüksək maraq": opened offers 2+ times but has not decided yet
// (no hotel selected, not declined) — the clients worth calling now.
function isHot(row: ClientRow): boolean {
  return (row.total_views ?? 0) >= 2 && !row.decided;
}

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp  = await searchParams;
  const q   = sp.q   ?? '';
  const tag = sp.tag ?? '';
  const src = sp.source ?? '';
  const hot = sp.hot === '1';
  const mgr = sp.m ?? '';            // owner: filter by responsible manager ('none' = unassigned)
  const st  = STATUS_FILTERS.some(f => f.key === sp.st) ? (sp.st ?? '') : '';
  const openAssign = sp.new === '1'; // owner: open "Yeni müştəri təyin et" right away

  const { supabase, user } = await getAuth();
  if (!user) redirect('/login');
  await linkPendingInvite();

  const { agencyId, isOwner } = await resolveAgency(user.id);

  // Owner: the whole agency base. Manager: only the cards assigned to them
  // (RLS enforces the same).
  let query = supabase
    .from('clients')
    .select('id, full_name, phone, email, tags, source, preferred_destinations, budget_min, budget_max, currency, travelers, assigned_manager_id, assigned_by, is_new_assignment, assigned_at, interest, created_at, offers(count)')
    .order('created_at', { ascending: false })
    .limit(200);
  query = isOwner ? query.eq('agency_owner_id', user.id) : query.eq('assigned_manager_id', user.id);

  // Strip PostgREST filter syntax characters so user input can't break the filter
  const safeQ = q.replace(/[%,.()\[\]:*]/g, '').trim();
  if (safeQ) query = query.or(`full_name.ilike.%${safeQ}%,phone.ilike.%${safeQ}%`);
  if (tag) query = query.contains('tags', [tag]);
  if (src) query = query.eq('source', src);
  if (st === 'new') query = query.eq('is_new_assignment', true);
  if (isOwner && mgr === 'none') query = query.is('assigned_manager_id', null);
  else if (isOwner && mgr)       query = query.eq('assigned_manager_id', mgr);

  // Tags for the "Etiket" dropdown: from the whole visible base, not the filtered page
  let tagQuery = supabase.from('clients').select('tags').not('tags', 'eq', '{}').limit(2000);
  tagQuery = isOwner ? tagQuery.eq('agency_owner_id', user.id) : tagQuery.eq('assigned_manager_id', user.id);

  const [{ data: rawClients }, { data: tagRows }, canExportPlan, team, load] = await Promise.all([
    query,
    tagQuery,
    agencyHasFeature(user.id, 'clientExport'),
    isOwner ? getTeam(agencyId) : Promise.resolve([]),
    isOwner ? getTeamLoad(agencyId) : Promise.resolve({} as Record<string, { clients: number; unopened: number }>),
  ]);
  const teamName: Record<string, string> = Object.fromEntries(team.map(t => [t.id, personLabel(t.name, t.id === user.id)]));
  const hasTeam = team.length > 1;
  const pickTeam = team.map(t => ({ id: t.id, name: teamName[t.id] }));
  // Exporting the whole base is the owner's job
  const canExport = canExportPlan && isOwner;
  let clients = (rawClients ?? []) as ClientRow[];

  // Enrich with what happened to their offers
  if (clients.length > 0) {
    const { data: offerStats } = await supabase
      .from('offers')
      .select('client_id, views_count, last_viewed_at, status, customer_response')
      .in('client_id', clients.map(c => c.id));

    const statsMap: Record<string, { views: number; lastViewed: string | null; decided: boolean; stage: ClientStage }> = {};
    for (const o of (offerStats ?? [])) {
      if (!o.client_id) continue;
      const e = statsMap[o.client_id] ?? { views: 0, lastViewed: null, decided: false, stage: 'none' as ClientStage };
      e.views += o.views_count ?? 0;
      if (o.status === 'selected' || o.customer_response === 'not_interested') e.decided = true;
      if (o.last_viewed_at && (!e.lastViewed || o.last_viewed_at > e.lastViewed)) e.lastViewed = o.last_viewed_at;
      const stage: ClientStage = o.status === 'selected' ? 'selected' : o.customer_response ? 'responded' : (o.views_count ?? 0) > 0 ? 'viewed' : 'none';
      if (STAGE_RANK[stage] > STAGE_RANK[e.stage]) e.stage = stage;
      statsMap[o.client_id] = e;
    }
    clients = clients.map(c => ({
      ...c,
      total_views:    statsMap[c.id]?.views ?? 0,
      last_viewed_at: statsMap[c.id]?.lastViewed ?? null,
      decided:        statsMap[c.id]?.decided ?? false,
      stage:          statsMap[c.id]?.stage ?? 'none',
    }));
  }

  if (hot) clients = clients.filter(isHot);
  if (st && st !== 'new') clients = clients.filter(c => c.stage === st);
  // A manager's newly assigned leads come first
  if (!isOwner) clients = [...clients].sort((a, b) => Number(b.is_new_assignment) - Number(a.is_new_assignment));
  const newCount = clients.filter(c => c.is_new_assignment).length;

  const allTags = Array.from(new Set(((tagRows ?? []) as { tags: string[] | null }[]).flatMap(r => r.tags ?? [])))
    .sort((a, b) => a.localeCompare(b, 'az'));
  if (tag && !allTags.includes(tag)) allTags.unshift(tag);

  function buildFilter(key: string, val: string) {
    const params = new URLSearchParams({ q, tag, source: src, hot: hot ? '1' : '', m: mgr, st });
    params.set(key, val);
    for (const k of ['hot', 'm', 'tag', 'source', 'q', 'st']) if (!params.get(k)) params.delete(k);
    const qs = params.toString();
    return qs ? `/dashboard/clients?${qs}` : '/dashboard/clients';
  }

  const chipCls = (active: boolean) => `chip ${active ? 'chip-active' : ''}`;

  const offerHref = (c: ClientRow) => `/create?clientId=${encodeURIComponent(c.id)}`;
  const statusChips = isOwner ? STATUS_FILTERS : STATUS_FILTERS.filter(f => f.key !== 'new' || newCount > 0 || st === 'new');

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      {!isOwner && <LiveRefresh userId={user.id} />}
      <PageTitle
        title={isOwner ? 'Müştərilər' : 'Müştərilərim'}
        subtitle={isOwner
          ? `${clients.length} müştəri · agentliyin ümumi bazası`
          : `${clients.length} müştəri${newCount ? ` · ${newCount} yeni` : ''} · sizə təyin olunanlar`}
        actions={
          isOwner ? (
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {canExport && (
                // A file download from an API route, not a page: a plain link is right here
                // eslint-disable-next-line @next/next/no-html-link-for-pages
                <a href="/api/clients/export" className="btn btn-md btn-ghost px-3" title="Bazanı CSV faylı kimi yüklə">
                  <Icon name="download" className="w-4 h-4" />
                  <span className="hidden sm:inline">CSV</span>
                </a>
              )}
              <AssignClient
                team={team.map(t => ({ id: t.id, name: teamName[t.id], clients: load[t.id]?.clients ?? 0, unopened: load[t.id]?.unopened ?? 0 }))}
                defaultOpen={openAssign}
              />
            </div>
          ) : (
            <Link href="/create" className="btn btn-md btn-primary">
              <Icon name="plus" className="w-4 h-4" strokeWidth={2} />
              Yeni təklif
            </Link>
          )
        }
      />

      {/* One filter row: search + concise dropdowns (apply on change) */}
      <div className="space-y-3">
        <form method="GET" className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Icon name="search" className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="search" name="q" defaultValue={q} placeholder="Ad və ya telefon — Enter" className="input h-9 pl-9" />
          </div>
          <div className="grid grid-cols-2 sm:flex gap-2">
            {isOwner && hasTeam && (
              <FilterSelect name="m" defaultValue={mgr} label="Menecer" className="sm:w-48 col-span-2 sm:col-span-1">
                <option value="">Bütün menecerlər</option>
                {team.map(t => (
                  <option key={t.id} value={t.id}>{teamName[t.id]} · {load[t.id]?.clients ?? 0}</option>
                ))}
                <option value="none">Təyin olunmayıb</option>
              </FilterSelect>
            )}
            <FilterSelect name="source" defaultValue={src} label="Mənbə" className="sm:w-40">
              <option value="">Bütün mənbələr</option>
              {(Object.keys(SOURCE_LABELS) as ClientSource[]).map(s => (
                <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
              ))}
            </FilterSelect>
            <FilterSelect name="tag" defaultValue={tag} label="Etiket" className="sm:w-40">
              <option value="">Bütün etiketlər</option>
              {allTags.map(t => <option key={t} value={t}>#{t}</option>)}
            </FilterSelect>
          </div>
          {hot && <input type="hidden" name="hot" value="1" />}
          {st && <input type="hidden" name="st" value={st} />}
        </form>

        {/* Core pipeline states only */}
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
          {statusChips.map(f => (
            <Link key={f.key || 'all'} href={buildFilter('st', f.key)} className={chipCls(st === f.key)}>{f.label}</Link>
          ))}
          <Link href={buildFilter('hot', hot ? '' : '1')} className={chipCls(hot)} title="Təklifə 2+ dəfə baxıb, hələ qərar verməyən müştərilər">
            <Icon name="flame" className="w-3.5 h-3.5" />
            Yüksək maraq
          </Link>
        </div>
      </div>

      {/* Client list */}
      {clients.length === 0 ? (
        <div className="card text-center py-16 px-5">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Icon name="user" className="w-6 h-6" />
          </div>
          <p className="text-ink font-medium text-sm mt-4">Müştəri tapılmadı</p>
          <p className="text-slate-500 text-sm mt-1">
            {isOwner
              ? 'Gələn müraciəti “Yeni müştəri təyin et” ilə əlavə edin və menecerə verin.'
              : 'Rəhbər sizə müştəri təyin edəndə və ya özünüz təklif göndərəndə burada görünəcək.'}
          </p>
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100">
          {clients.map(c => {
            const isHotClient = isHot(c);
            const offerCount  = c.offers?.[0]?.count ?? 0;
            const travelersText = `${c.travelers.adults} böyük${c.travelers.children > 0 ? `, ${c.travelers.children} uşaq` : ''}`;
            const isNewForMe  = c.is_new_assignment && !isOwner;
            const fromOwner   = !isOwner && c.assigned_at && c.assigned_by && c.assigned_by !== user.id;
            type Badge = { key: string; label: string; cls: string; icon?: 'flame' };
            const badges: Badge[] = [
              ...(isNewForMe ? [{ key: 'new', label: 'Yeni', cls: 'pill-strong' }] : []),
              ...(isOwner && c.is_new_assignment ? [{ key: 'unopened', label: 'Açılmayıb', cls: 'pill-brand' }] : []),
              ...(isHotClient ? [{ key: 'hot', label: 'Yüksək maraq', cls: 'pill-brand', icon: 'flame' as const }] : []),
              ...c.tags.map(t => ({ key: `t-${t}`, label: `#${t}`, cls: 'pill-neutral hidden sm:inline-flex' })),
            ].slice(0, 2);
            return (
              <li key={c.id} className={`flex items-center ${isNewForMe ? 'bg-brand-50/60' : ''}`}>
                <Link
                  href={`/dashboard/clients/${c.id}`}
                  className="flex-1 min-w-0 flex items-center gap-3 sm:gap-4 pl-4 sm:pl-5 pr-2 py-3.5 hover:bg-slate-50/70 transition-colors group"
                >
                  <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 items-center justify-center font-semibold text-sm flex-shrink-0 hidden sm:flex" aria-hidden>
                    {c.full_name.charAt(0).toUpperCase()}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-medium text-ink text-sm truncate">{c.full_name}</span>
                      {/* at most two quiet badges */}
                      {badges.map(b => (
                        <span key={b.key} className={`pill flex-shrink-0 ${b.cls}`}>
                          {b.icon && <Icon name={b.icon} className="w-3 h-3" />}
                          {b.label}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-x-3 gap-y-0.5 mt-0.5 flex-wrap text-xs text-slate-500">
                      {c.phone && <span className="tabular-nums">{formatPhone(c.phone)}</span>}
                      <span>{travelersText}</span>
                      <span className="hidden sm:inline">{sourceLabel(c.source)}</span>
                      {isOwner && hasTeam && (
                        <span className={`inline-flex items-center gap-1 ${c.assigned_manager_id ? '' : 'text-slate-400'}`}>
                          <Icon name="user" className="w-3 h-3 text-slate-400" />
                          {c.assigned_manager_id ? (teamName[c.assigned_manager_id] ?? 'Menecer') : 'Təyin olunmayıb'}
                        </span>
                      )}
                      {fromOwner && <span className="text-brand-700">Rəhbər təyin etdi · {timeAgo(c.assigned_at!)}</span>}
                      <span className="sm:hidden">{offerCount} təklif</span>
                    </div>
                  </div>

                  <div className="text-right flex-shrink-0 hidden sm:block">
                    <p className="text-sm text-ink">{offerCount} <span className="text-slate-500 text-xs">təklif</span></p>
                    {(c.total_views ?? 0) > 0 && <p className="text-xs text-slate-500">{c.total_views} baxış</p>}
                  </div>
                </Link>
                <div className="flex items-center gap-1 pr-3 sm:pr-5 flex-shrink-0">
                  {isOwner && hasTeam && (
                    <ReassignButton clientId={c.id} clientName={c.full_name} current={c.assigned_manager_id} team={pickTeam} />
                  )}
                  {!isOwner && (
                    <Link href={offerHref(c)} className={`btn btn-sm ${isNewForMe ? 'btn-primary' : 'btn-secondary'}`}>
                      <span className="hidden sm:inline">Təklif hazırla →</span>
                      <span className="sm:hidden">Təklif →</span>
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
