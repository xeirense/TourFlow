import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/auth';
import { getPlatformAdmin } from '@/lib/platform-admin';
import { PLANS } from '@/lib/planConfig';
import { azDate } from '@/lib/billing';
import {
  FREE_DB_BYTES, FREE_STORAGE_BYTES, buildAlerts, loadAgencies, loadHealth, loadPayments, type Alert,
} from '@/lib/platform-data';
import Icon from '@/app/components/Icon';
import AgenciesAdmin from './agencies/AgenciesAdmin';
import LogoutButton from '@/app/billing/LogoutButton';

export const metadata = { title: 'Platforma paneli' };
export const dynamic  = 'force-dynamic';

const mb = (b: number) => b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`;

const ALERT_STYLE: Record<Alert['level'], { box: string; icon: 'alert' | 'clock' | 'info' }> = {
  danger: { box: 'border-red-200 bg-red-50 text-red-800',       icon: 'alert' },
  warn:   { box: 'border-amber-200 bg-amber-50 text-amber-900', icon: 'clock' },
  info:   { box: 'border-slate-200 bg-white text-slate-700',    icon: 'info'  },
};

export default async function AdminHome() {
  const { user } = await getAuth();
  if (!user) redirect('/login');
  if (!(await getPlatformAdmin())) redirect('/dashboard');

  const [agencies, payments, health] = await Promise.all([loadAgencies(), loadPayments(), loadHealth()]);
  const alerts = buildAlerts(agencies, health);

  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const paidNow    = agencies.filter(a => a.state === 'paid');
  const mrr        = paidNow.reduce((n, a) => n + (PLANS[a.plan_tier ?? 'growth']?.price ?? 0), 0);
  const thisMonth  = payments.filter(p => new Date(p.created_at) >= monthStart).reduce((n, p) => n + p.amount, 0);
  const managers   = agencies.reduce((n, a) => n + a.managers, 0);
  const offers30   = agencies.reduce((n, a) => n + a.offers30, 0);

  const kpis = [
    { label: 'Agentliklər',      value: agencies.length },
    { label: 'Sınaqda',          value: agencies.filter(a => a.state === 'trial').length },
    { label: 'Ödənişli',         value: paidNow.length },
    { label: 'Girişi bağlı',     value: agencies.filter(a => !a.hasAccess).length },
    { label: 'Aylıq gəlir',      value: `${mrr} ₼` },
    { label: 'Bu ay ödənilib',   value: `${thisMonth} ₼` },
    { label: 'Menecerlər',       value: managers },
    { label: 'Təklif (30 gün)',  value: offers30 },
  ];

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 bg-ink rounded-lg flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0">TF</span>
            <span className="font-semibold truncate"><span className="hidden sm:inline">Platforma paneli</span><span className="sm:hidden">Panel</span></span>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/admin/hotels" className="btn btn-md btn-ghost">Otellər</Link>
            <div className="w-24"><LogoutButton /></div>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Totals */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {kpis.map(k => (
            <div key={k.label} className="card px-4 py-3">
              <p className="text-xs text-slate-500">{k.label}</p>
              <p className="mt-0.5 text-xl font-semibold text-ink tabular-nums">{k.value}</p>
            </div>
          ))}
        </section>

        {/* Alerts */}
        <section>
          <h2 className="font-semibold text-ink">Bildirişlər</h2>
          {alerts.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Diqqət tələb edən heç nə yoxdur.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {alerts.map((al, i) => (
                <li key={i} className={`rounded-lg border px-3.5 py-2.5 flex gap-2.5 ${ALERT_STYLE[al.level].box}`}>
                  <Icon name={ALERT_STYLE[al.level].icon} className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{al.title}</p>
                    <p className="text-xs opacity-80 mt-0.5 break-words">{al.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Agencies */}
        <section>
          <h2 className="font-semibold text-ink">Agentliklər</h2>
          <p className="text-sm text-slate-500 mt-0.5">Giriş yalnız 14 günlük sınaqda və ya ödənilmiş ayda açıqdır. Ödənişi burada təsdiqləyin.</p>
          <AgenciesAdmin />
        </section>

        {/* Payments */}
        <section>
          <h2 className="font-semibold text-ink">Ödənişlər</h2>
          {payments.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Hələ ödəniş qeydə alınmayıb.</p>
          ) : (
            <div className="mt-3 card overflow-x-auto">
              <table className="w-full text-sm min-w-[560px]">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-100">
                    <th className="px-4 py-2 font-medium">Tarix</th>
                    <th className="px-4 py-2 font-medium">Agentlik</th>
                    <th className="px-4 py-2 font-medium">Plan</th>
                    <th className="px-4 py-2 font-medium text-right">Məbləğ</th>
                    <th className="px-4 py-2 font-medium">Keçərlidir</th>
                    <th className="px-4 py-2 font-medium">Qeyd</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map(p => (
                    <tr key={p.id} className="border-b border-slate-50 last:border-0">
                      <td className="px-4 py-2 text-slate-600">{azDate(p.created_at)}</td>
                      <td className="px-4 py-2 text-ink">{p.agency_name}</td>
                      <td className="px-4 py-2 text-slate-600">{PLANS[p.plan_tier as keyof typeof PLANS]?.name ?? p.plan_tier} · {p.months} ay</td>
                      <td className="px-4 py-2 text-right tabular-nums text-ink">{p.amount} ₼</td>
                      <td className="px-4 py-2 text-slate-600">{azDate(p.paid_until)}-dək</td>
                      <td className="px-4 py-2 text-slate-500">{p.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Supabase */}
        <section>
          <h2 className="font-semibold text-ink">Supabase vəziyyəti</h2>
          {!health ? (
            <p className="mt-2 text-sm text-slate-500">Məlumat oxunmadı.</p>
          ) : (
            <div className="mt-3 grid md:grid-cols-2 gap-3">
              {[
                { label: 'Verilənlər bazası', used: health.db_bytes,      limit: FREE_DB_BYTES,      extra: '' },
                { label: 'Fayl yaddaşı',      used: health.storage_bytes, limit: FREE_STORAGE_BYTES, extra: ` · ${health.storage_files} fayl` },
              ].map(b => {
                const pct = Math.min(100, Math.round((b.used / b.limit) * 100));
                return (
                  <div key={b.label} className="card p-4">
                    <div className="flex justify-between text-sm">
                      <span className="text-ink font-medium">{b.label}</span>
                      <span className="text-slate-600 tabular-nums">{mb(b.used)} / {mb(b.limit)}{b.extra}</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className={`h-full ${pct >= 80 ? 'bg-red-500' : 'bg-brand-600'}`} style={{ width: `${Math.max(pct, 1)}%` }} />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">{pct}% · pulsuz plan limitinə görə</p>
                  </div>
                );
              })}
              <div className="card p-4 text-sm space-y-1.5">
                <p className="flex justify-between"><span className="text-slate-600">İstifadəçilər</span><span className="tabular-nums text-ink">{health.users}</span></p>
                <p className="flex justify-between"><span className="text-slate-600">Son 7 gündə daxil olan</span><span className="tabular-nums text-ink">{health.signins_7d}</span></p>
                <p className="flex justify-between"><span className="text-slate-600">E-poçtu təsdiqlənməyib</span><span className="tabular-nums text-ink">{health.unconfirmed_users}</span></p>
                <p className="flex justify-between"><span className="text-slate-600">RLS-siz cədvəl</span><span className={`tabular-nums ${health.no_rls.length ? 'text-red-600 font-medium' : 'text-ink'}`}>{health.no_rls.length}</span></p>
                <p className="flex justify-between"><span className="text-slate-600">Gecikən xatırlatmalar</span><span className="tabular-nums text-ink">{health.overdue_reminders}</span></p>
              </div>
              <div className="card p-4 text-sm">
                <p className="text-ink font-medium">Ən böyük cədvəllər</p>
                <ul className="mt-2 space-y-1">
                  {health.big_tables.map(t => (
                    <li key={t.name} className="flex justify-between text-slate-600"><span>{t.name}</span><span className="tabular-nums">{mb(t.bytes)}</span></li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
