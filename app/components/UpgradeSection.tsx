import Link from 'next/link';
import Icon, { type IconName } from './Icon';

export interface UpgradeItem {
  icon:  IconName;
  title: string;
  desc:  string;
}

/**
 * One calm block at the bottom of a page listing what a higher plan adds,
 * instead of lock cards scattered between the features the agency does have.
 */
export default function UpgradeSection(
  { items, plan = 'Growth', title }: { items: UpgradeItem[]; plan?: string; title?: string },
) {
  if (!items.length) return null;
  return (
    <section className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">{title ?? `${plan} planında əlavə olaraq`}</h2>
          <p className="text-xs text-slate-500 mt-0.5">Bu bölmələr cari planınıza daxil deyil</p>
        </div>
        <Link href="/dashboard/plan" className="btn btn-sm btn-primary flex-shrink-0">
          Planı yüksəlt
        </Link>
      </div>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-px bg-slate-100">
        {items.map(it => (
          <li key={it.title} className="bg-white px-5 py-4 flex items-start gap-3">
            <span className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 flex items-center justify-center flex-shrink-0">
              <Icon name={it.icon} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{it.title}</p>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{it.desc}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
