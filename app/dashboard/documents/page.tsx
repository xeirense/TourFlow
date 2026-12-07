import type { Metadata } from 'next';
import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { getCurrentUserRole, getTeam } from '@/lib/role';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';
import FilterSelect from '@/app/components/FilterSelect';
import { personLabel } from '@/lib/people';

export const metadata: Metadata = { title: 'Sənədlər' };

const TYPE_LABEL: Record<string, string> = {
  contract: 'Müqavilə', voucher: 'Voucher', receipt: 'Ödəniş qəbzi', visa: 'Viza siyahısı',
};
const TYPES = Object.keys(TYPE_LABEL);

interface DocRow {
  id: string; offer_id: string; type: string; version: number; created_at: string; created_by: string | null;
  offers: { client_name: string; destination: string } | null;
}

/**
 * Every generated document in one list. The owner sees the whole agency's
 * (filterable by manager); a manager only the documents of their own offers
 * (RLS). Documents are made inside an offer, so each row opens that offer's
 * documents page.
 */
export default async function DocumentsListPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const me = await getCurrentUserRole();
  const { supabase } = await getAuth();
  const isOwner = me.role === 'owner';
  const team = isOwner ? await getTeam(me.userId) : [];
  const nameOf: Record<string, string> = Object.fromEntries(team.map(t => [t.id, personLabel(t.name, t.id === me.userId)]));
  const mgr  = isOwner && sp.m && nameOf[sp.m] ? sp.m : '';
  const type = TYPES.includes(sp.t ?? '') ? sp.t! : '';
  const href = (t: string) => {
    const p = new URLSearchParams();
    if (mgr) p.set('m', mgr);
    if (t) p.set('t', t);
    const q = p.toString();
    return q ? `/dashboard/documents?${q}` : '/dashboard/documents';
  };

  let query = supabase
    .from('documents')
    .select('id, offer_id, type, version, created_at, created_by, offers(client_name, destination)')
    .order('created_at', { ascending: false })
    .limit(200);
  // Manager: RLS returns only documents of their own offers or made by them
  if (isOwner) query = query.eq('agency_id', me.userId);
  if (mgr) query = query.eq('created_by', mgr);
  if (type) query = query.eq('type', type);
  const { data } = await query;
  const docs = (data ?? []) as unknown as DocRow[];

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      <PageTitle
        title={isOwner ? "Sənədlər" : "Sənədlərim"}
        subtitle={isOwner ? 'Agentliyin hazırladığı müqavilə, qəbz, voucher və viza siyahıları' : 'Sizin hazırladığınız sənədlər'}
      />

      {/* One filter row: document type chips + (owner) manager */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 flex-1">
          <Link href={href('')} className={`chip ${!type ? 'chip-active' : ''}`}>Hamısı</Link>
          {TYPES.map(t => (
            <Link key={t} href={href(t)} className={`chip ${type === t ? 'chip-active' : ''}`}>{TYPE_LABEL[t]}</Link>
          ))}
        </div>
        {isOwner && team.length > 1 && (
          <form method="GET">
            {type && <input type="hidden" name="t" value={type} />}
            <FilterSelect name="m" defaultValue={mgr} label="Menecer" className="sm:w-56">
              <option value="">Bütün menecerlər</option>
              {team.map(t => <option key={t.id} value={t.id}>{nameOf[t.id]}</option>)}
            </FilterSelect>
          </form>
        )}
      </div>

      {docs.length === 0 ? (
        <div className="card text-center py-14 px-5">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Icon name="file" className="w-6 h-6" />
          </div>
          <p className="text-ink font-medium text-sm mt-4">{type || mgr ? 'Bu filtrə uyğun sənəd yoxdur' : 'Hələ sənəd yoxdur'}</p>
          <p className="text-slate-500 text-sm mt-1 max-w-md mx-auto">
            Sənəd təklifin içindən hazırlanır: “Təkliflər” siyahısında təklifin menyusunu (⋯) açın və “Sənədlər”i seçin.
          </p>
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100">
          {docs.map(d => (
            <li key={d.id}>
              <Link href={`/dashboard/offers/${d.offer_id}/documents`} className="flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 hover:bg-slate-50/70 group">
                <span className="w-9 h-9 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center flex-shrink-0" aria-hidden>
                  <Icon name="file" className="w-4 h-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-ink truncate">
                    {d.offers ? <span className="font-medium">{d.offers.client_name}</span> : <span className="text-slate-400">Təklif silinib</span>}
                    {d.offers && <span className="text-slate-500"> · {d.offers.destination}</span>}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {TYPE_LABEL[d.type] ?? d.type}
                    {d.version > 1 && <span className="text-slate-400"> · {d.version}-ci versiya</span>}
                    <span className="sm:hidden"> · {new Date(d.created_at).toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit' })}</span>
                  </p>
                </div>
                {isOwner && team.length > 1 && (
                  <span className="hidden md:block w-44 text-xs text-slate-500 truncate">
                    {d.created_by && nameOf[d.created_by] ? nameOf[d.created_by] : '—'}
                  </span>
                )}
                <span className="hidden sm:block w-24 text-right text-xs text-slate-500 tabular-nums flex-shrink-0">
                  {new Date(d.created_at).toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                </span>
                <Icon name="chevron" className="w-4 h-4 text-slate-300 group-hover:text-slate-500 flex-shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
