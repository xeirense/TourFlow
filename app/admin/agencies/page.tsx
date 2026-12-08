import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getPlatformAdmin } from '@/lib/platform-admin';
import AgenciesAdmin from './AgenciesAdmin';

export const metadata = { title: 'Agentliklər və ödənişlər — TourFlow' };
export const dynamic  = 'force-dynamic';

export default async function AdminAgenciesPage() {
  if (!(await getPlatformAdmin())) redirect('/dashboard');
  return (
    <main className="min-h-screen bg-slate-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-ink">Agentliklər və ödənişlər</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Giriş yalnız 14 günlük sınaqda və ya ödənilmiş ayda açıqdır. Ödənişi burada təsdiqləyin.
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/admin/hotels" className="btn btn-md btn-secondary">Otellər</Link>
            <Link href="/dashboard" className="btn btn-md btn-ghost">Panelə qayıt</Link>
          </div>
        </div>
        <AgenciesAdmin />
      </div>
    </main>
  );
}
