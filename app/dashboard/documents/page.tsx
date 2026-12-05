import type { Metadata } from 'next';
import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { getCurrentUserRole, getTeam } from '@/lib/role';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';

export const metadata: Metadata = { title: 'Sənədlər' };

const TYPE_LABEL: Record<string, string> = {
  contract: 'Müqavilə', receipt: 'Ödəniş qəbzi', voucher: 'Voucher', visa: 'Viza siyahısı',
};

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
  const nameOf: Record<string, string> = Object.fromEntries(team.map(t => [t.id, t.isOwner ? 'Siz' : t.name]));
  const mgr = isOwner && sp.m && nameOf[sp.m] ? sp.m : '';

  let query = supabase
    .from('documents')
    .select('id, offer_id, type, version, created_at, created_by, offers(client_name, destination)')
    .order('created_at', { ascending: false })
    .limit(200);
  // Manager: RLS returns only documents of their own offers or made by them
  if (isOwner) query = query.eq('agency_id', me.userId);
  if (mgr) query = query.eq('created_by', mgr);
  const { data } = await query;
  const docs = (data ?? []) as unknown as DocRow[];

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      <PageTitle
        title="Sənədlər"
        subtitle={isOwner ? 'Agentliyin hazırladığı müqavilə, qəbz, voucher və viza siyahıları' : 'Sizin hazırladığınız sənədlər'}
      />

      {isOwner && team.length > 1 && (
        <form method="GET" className="flex gap-2">
          <select name="m" defaultValue={mgr} aria-label="Menecer" className="input flex-1 min-w-0 sm:flex-none sm:w-72">
            <option value="">Bütün menecerlər ({team.length})</option>
            {team.map(t => <option key={t.id} value={t.id}>{t.isOwner ? `${t.name} (siz)` : t.name}</option>)}
          </select>
          <button type="submit" className="btn btn-md btn-secondary">Göstər</button>
        </form>
      )}

      {docs.length === 0 ? (
        <div className="card text-center py-14 px-5">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Icon name="file" className="w-6 h-6" />
          </div>
          <p className="text-ink font-medium text-sm mt-4">Hələ sənəd yoxdur</p>
          <p className="text-slate-500 text-sm mt-1 max-w-md mx-auto">
            Sənəd təklifin içindən hazırlanır: “Təkliflər” siyahısında təklifin menyusunu (⋯) açın və “Sənədlər”i seçin.
          </p>
        </div>
      ) : (
        <ul className="card divide-y divide-slate-100">
          {docs.map(d => (
            <li key={d.id}>
              <Link href={`/dashboard/offers/${d.offer_id}/documents`} className="flex items-center gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50/70 group">
                <Icon name="file" className="w-4 h-4 text-slate-400 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-ink truncate">
                    <span className="font-medium">{TYPE_LABEL[d.type] ?? d.type}</span>
                    {d.version > 1 && <span className="text-slate-400"> · v{d.version}</span>}
                    {d.offers && <span className="text-slate-600"> — {d.offers.client_name}, {d.offers.destination}</span>}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(d.created_at).toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    {isOwner && d.created_by && nameOf[d.created_by] && <> · {nameOf[d.created_by]}</>}
                  </p>
                </div>
                <Icon name="chevron" className="w-4 h-4 text-slate-300 group-hover:text-slate-500 flex-shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
