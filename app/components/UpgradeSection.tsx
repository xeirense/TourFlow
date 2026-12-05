import Link from 'next/link';
import type { IconName } from './Icon';
import Icon from './Icon';

export interface UpgradeItem {
  icon:  IconName;
  title: string;
  desc:  string;
}

/**
 * One quiet line at the bottom of a page naming what a higher plan adds —
 * no grid of locked cards. Only the owner gets the "Planı yüksəlt" button;
 * a manager is told that the owner changes the plan.
 */
export default function UpgradeSection(
  { items, plan = 'Growth', canUpgrade = true }: { items: UpgradeItem[]; plan?: string; title?: string; canUpgrade?: boolean },
) {
  if (!items.length) return null;
  return (
    <section className="rounded-xl border border-dashed border-slate-300 bg-white/60 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
      <Icon name="lock" className="w-4 h-4 text-slate-400 flex-shrink-0 hidden sm:block" />
      <p className="flex-1 min-w-0 text-xs text-slate-600 leading-relaxed">
        <span className="font-medium text-ink">{plan} planında: </span>
        {items.map(i => i.title).join(', ')}.
        {!canUpgrade && <span className="text-slate-500"> Planı agentlik rəhbəri dəyişir.</span>}
      </p>
      {canUpgrade && (
        <Link href="/dashboard/plan" className="btn btn-sm btn-secondary flex-shrink-0 self-start sm:self-auto">
          Planlara bax
        </Link>
      )}
    </section>
  );
}
