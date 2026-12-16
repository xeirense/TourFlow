'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon, { type IconName } from '@/app/components/Icon';

export interface OnboardingStep {
  key:   string;
  title: string;
  desc:  string;
  href:  string;
  cta:   string;
  icon:  IconName;
  done:  boolean;
}

/**
 * First-run checklist for a new agency. Disappears once every step is done,
 * or when the owner hides it (remembered in this browser).
 */
export default function Onboarding({ steps, userId }: { steps: OnboardingStep[]; userId: string }) {
  const storageKey = `tf_onboarding_hidden_${userId}`;
  const [hidden, setHidden] = useState(true); // avoid flash before localStorage is read

  useEffect(() => {
    setHidden(localStorage.getItem(storageKey) === '1');
  }, [storageKey]);

  const [open, setOpen] = useState(false);
  const doneCount = steps.filter(s => s.done).length;
  if (hidden || doneCount === steps.length) return null;
  const next = steps.find(s => !s.done)!;

  // Compact by default: one line with progress and the next step; the full list on demand.
  return (
    <section className="card-lg overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-2.5">
        <span className="relative w-8 h-8 flex-shrink-0" aria-hidden="true">
          <svg viewBox="0 0 36 36" className="w-8 h-8 -rotate-90">
            <circle cx="18" cy="18" r="15" fill="none" stroke="#E2E8F0" strokeWidth="4" />
            <circle cx="18" cy="18" r="15" fill="none" stroke="#0051D5" strokeWidth="4" strokeLinecap="round"
              strokeDasharray={`${(doneCount / steps.length) * 94.2} 94.2`} />
          </svg>
        </span>
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex-1 min-w-0 text-left">
          <p className="text-sm text-ink truncate">
            <span className="font-medium">Hesabın hazırlığı {doneCount}/{steps.length}</span>
            <span className="text-slate-500"> · növbəti: {next.title}</span>
          </p>
        </button>
        <Link href={next.href} className="btn btn-sm btn-secondary flex-shrink-0 hidden sm:inline-flex">
          <Icon name={next.icon} className="w-3.5 h-3.5" />
          {next.cta}
        </Link>
        <button type="button" onClick={() => setOpen(o => !o)} className="btn btn-sm btn-ghost px-2" aria-label={open ? 'Siyahını bağla' : 'Bütün addımlar'} title={open ? 'Bağla' : 'Bütün addımlar'}>
          <Icon name="down" className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => { localStorage.setItem(storageKey, '1'); setHidden(true); }}
          className="btn btn-sm btn-ghost px-2"
          aria-label="Gizlət"
          title="Gizlət"
        >
          <Icon name="x" className="w-4 h-4" />
        </button>
      </div>
      {open && (
        <ol className="border-t border-slate-100 divide-y divide-slate-100">
          {steps.map(s => (
            <li key={s.key} className="flex items-center gap-3 px-4 py-2">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${s.done ? 'bg-brand-600 text-white' : 'border border-slate-300'}`}>
                {s.done && <Icon name="check" className="w-3 h-3" strokeWidth={2.5} />}
              </span>
              <p className={`flex-1 min-w-0 text-sm truncate ${s.done ? 'text-slate-400 line-through' : 'text-ink'}`}>{s.title}</p>
              {!s.done && (
                <Link href={s.href} className="text-xs font-medium text-brand-600 hover:underline flex-shrink-0">{s.cta}</Link>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
