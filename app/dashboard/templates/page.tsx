'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';
import { INCLUDE_LABELS, matchesTemplate, type OfferTemplateRow } from '@/lib/templates';

/**
 * The agency's offer templates, shared by the owner and every manager. Each is
 * a whole offer without the customer (saved from the offer form with "Şablon
 * kimi yadda saxla"); "Təklif yarat" opens the form filled with it.
 */
export default function TemplatesPage() {
  const [own,      setOwn]      = useState<OfferTemplateRow[]>([]);
  const [enabled,  setEnabled]  = useState<boolean | null>(null);
  const [isOwner,  setIsOwner]  = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [query,    setQuery]    = useState('');
  const found = own.filter(t => matchesTemplate(t, query));

  useEffect(() => {
    fetch('/api/plan-status').then(r => r.json())
      .then(d => { setEnabled(!!d?.features?.templates); setIsOwner(d?.isOwner !== false); })
      .catch(() => setEnabled(false));
    fetch('/api/templates').then(r => r.json())
      .then(d => { if (Array.isArray(d)) setOwn(d); })
      .catch(() => {});
  }, []);

  async function remove(id: string, name: string) {
    if (!confirm(`“${name}” şablonunu silmək istəyirsiniz?`)) return;
    setDeleting(id);
    const r = await fetch(`/api/templates/${id}`, { method: 'DELETE' });
    if (r.ok) setOwn(prev => prev.filter(t => t.id !== id));
    else alert((await r.json().catch(() => null))?.error ?? 'Şablon silinmədi');
    setDeleting(null);
  }

  const row = (t: OfferTemplateRow) => (
    <li key={t.id} className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-ink truncate">{t.name}</p>
        <p className="text-xs text-slate-500 truncate mt-0.5">
          {t.destination || 'İstiqamət yoxdur'} · {t.nights} gecə
          {' · '}{t.adults} böyük{t.children > 0 ? `, ${t.children} uşaq` : ''}
          {t.includes.length > 0 && <span className="hidden sm:inline"> · {t.includes.map(i => INCLUDE_LABELS[i] ?? i).join(', ')}</span>}
        </p>
        {t.hotels?.length > 0 && (
          <p className="text-xs text-slate-400 truncate mt-0.5">
            {t.hotels.length} otel: {t.hotels.map(h => h.name).join(', ')}
          </p>
        )}
      </div>
      {t.can_delete && (
        <button type="button" onClick={() => remove(t.id, t.name)} disabled={deleting === t.id}
          className="btn btn-sm btn-ghost px-2" title="Sil" aria-label={`${t.name}: sil`}>
          <Icon name="trash" className="w-4 h-4" />
        </button>
      )}
      <Link href={`/create?template=${encodeURIComponent(t.id)}`} className="btn btn-sm btn-secondary flex-shrink-0">
        <span className="hidden sm:inline">Təklif yarat</span>
        <span className="sm:hidden">Yarat</span>
        <span aria-hidden>→</span>
      </Link>
    </li>
  );

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      <PageTitle title="Şablonlar" subtitle="Tez-tez satılan turları bir kliklə təklifə çevirin" />

      {enabled === false ? (
        <div className="card p-6 text-sm text-slate-600">
          <p className="font-medium text-ink">Şablonlar Growth planından aktivdir.</p>
          <p className="mt-1">
            {isOwner
              ? <>Planı <Link href="/dashboard/plan" className="text-brand-700 hover:underline">buradan</Link> dəyişə bilərsiniz.</>
              : 'Agentliyin planını rəhbər dəyişir.'}
          </p>
        </div>
      ) : (
        <section className="card-lg">
            <div className="card-head">
              <h2 className="card-title">Agentliyin şablonları</h2>
              <span className="text-xs text-slate-500 tabular-nums">{query ? `${found.length} / ${own.length}` : own.length}</span>
            </div>
            {own.length > 0 && (
              <div className="px-4 sm:px-5 pt-4">
                <label className="relative block">
                  <span className="sr-only">Şablon axtar</span>
                  <Icon name="search" className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Ölkə, şəhər, otel və ya şablonun adı"
                    className="input pl-9"
                  />
                </label>
              </div>
            )}
            {own.length === 0 ? (
              <p className="px-4 sm:px-5 py-5 text-sm text-slate-500">
                Hələ şablon yoxdur. Tez-tez satdığınız turu “Yeni təklif” formunda otelləri və qiymətləri ilə doldurun, sonra yuxarıdakı “Şablon kimi yadda saxla” düyməsini basın. Növbəti dəfə şablonu seçib yalnız müştərini və tarixləri yazacaqsınız.
              </p>
            ) : (
              found.length === 0 ? (
                <p className="px-4 sm:px-5 py-6 text-sm text-slate-500">“{query.trim()}” üzrə şablon tapılmadı.</p>
              ) : (
                <ul className="divide-y divide-slate-100 mt-2">{found.map(t => row(t))}</ul>
              )
            )}
        </section>
      )}
    </main>
  );
}
