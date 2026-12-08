'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { AgencyRow } from '@/lib/platform-data';
import { PLANS, type PlanTier } from '@/lib/planConfig';
import { accessState, azDate, type AccessState } from '@/lib/billing';

type Agency = AgencyRow;

const TIERS = Object.keys(PLANS) as PlanTier[];
type Filter = 'all' | 'blocked' | 'trial' | 'paid';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Hamısı' }, { key: 'blocked', label: 'Girişi bağlı' },
  { key: 'trial', label: 'Sınaqda' }, { key: 'paid', label: 'Ödənilib' },
];

function stateLabel(a: Agency): { text: string; cls: string } {
  if (a.is_admin) return { text: 'Admin', cls: 'pill-neutral' };
  const s: AccessState = accessState(a);
  const days = (iso: string | null) => iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)) : 0;
  switch (s) {
    case 'trial':       return { text: `Sınaq · ${days(a.trial_ends_at)} gün qalıb`, cls: 'pill-brand' };
    case 'paid':        return { text: `Ödənilib · ${azDate(a.paid_until)}-dək`, cls: 'pill-brand' };
    case 'trial_ended': return { text: `Sınaq bitib · ${azDate(a.trial_ends_at)}`, cls: 'pill-danger' };
    case 'payment_due': return { text: `Ödəniş gecikir · ${azDate(a.paid_until)}`, cls: 'pill-danger' };
    default:            return { text: 'Dayandırılıb', cls: 'pill-danger' };
  }
}

export default function AgenciesAdmin() {
  const [list, setList]       = useState<Agency[] | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [filter, setFilter]   = useState<Filter>('all');
  const [query, setQuery]     = useState('');
  const [payFor, setPayFor]   = useState<string | null>(null);
  const [busy, setBusy]       = useState<string | null>(null);
  const [flash, setFlash]     = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen]       = useState<string | null>(null);
  const router                = useRouter();

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/agencies', { cache: 'no-store' });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setError(j.error ?? 'Siyahı yüklənmədi'); return; }
    setError(null);
    setList(j.agencies);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(id: string, body: Record<string, unknown>, done: string) {
    setBusy(id);
    setFlash(null);
    const res = await fetch('/api/admin/agencies', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agencyId: id, ...body }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { setFlash({ ok: false, text: j.error ?? 'Alınmadı' }); return; }
    setFlash({ ok: true, text: done });
    setPayFor(null);
    await load();
    router.refresh();
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list ?? []).filter(a => {
      if (q && ![a.agency_name, a.email, a.whatsapp].some(v => v?.toLowerCase().includes(q))) return false;
      const s = accessState(a);
      if (filter === 'blocked') return !a.hasAccess;
      if (filter === 'trial')   return s === 'trial';
      if (filter === 'paid')    return s === 'paid';
      return true;
    });
  }, [list, filter, query]);

  const blockedCount = (list ?? []).filter(a => !a.hasAccess).length;

  return (
    <div className="mt-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex gap-1.5 overflow-x-auto">
          {FILTERS.map(f => (
            <button key={f.key} type="button" onClick={() => setFilter(f.key)}
              className={`flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border ${filter === f.key ? 'bg-ink text-white border-ink' : 'bg-white text-slate-600 border-slate-200'}`}>
              {f.label}{f.key === 'blocked' && blockedCount > 0 ? ` · ${blockedCount}` : ''}
            </button>
          ))}
        </div>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Ad, e-poçt və ya nömrə" className="input sm:max-w-xs sm:ml-auto" />
      </div>

      {flash && (
        <p className={`mt-4 rounded-lg border px-3 py-2 text-sm flex justify-between gap-3 ${flash.ok ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
          {flash.text}<button type="button" onClick={() => setFlash(null)} className="opacity-60">Bağla</button>
        </p>
      )}
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      {!list && !error && <p className="mt-6 text-sm text-slate-500">Yüklənir…</p>}
      {list && shown.length === 0 && <p className="mt-6 text-sm text-slate-500">Bu filtrdə agentlik yoxdur.</p>}

      <ul className="mt-4 space-y-3">
        {shown.map(a => {
          const st = stateLabel(a);
          return (
            <li key={a.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">{a.agency_name?.trim() || 'Adsız agentlik'}</p>
                  <p className="text-xs text-slate-500 mt-0.5 break-all">
                    {[a.email, a.whatsapp].filter(Boolean).join(' · ') || '—'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {PLANS[a.plan_tier ?? 'growth']?.name ?? a.plan_tier} · {a.managers} menecer · qeydiyyat {azDate(a.created_at)}
                    {a.lastPayment && ` · son ödəniş ${a.lastPayment.amount} ₼ (${azDate(a.lastPayment.created_at)})`}
                  </p>
                  <p className="text-xs text-slate-600 mt-1.5">
                    Son 30 gün: <b className="text-ink">{a.offers30}</b> təklif · {a.viewed30} baxılıb · {a.selected30} otel seçilib · {a.clients} müştəri
                    {a.lastActivity && ` · son fəaliyyət ${azDate(a.lastActivity)}`}
                  </p>
                </div>
                <span className={`pill ${st.cls}`}>{st.text}</span>
              </div>

              {!a.is_admin && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy === a.id} onClick={() => setPayFor(payFor === a.id ? null : a.id)}>
                    Ödəniş qəbul et
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary" disabled={busy === a.id}
                    onClick={() => { const d = window.prompt('Sınaq neçə gün uzadılsın? (1–30)', '7'); if (d) act(a.id, { action: 'extend_trial', days: Number(d) }, 'Sınaq uzadıldı'); }}>
                    Sınağı uzat
                  </button>
                  {a.hasAccess && (
                    <button type="button" className="btn btn-sm btn-ghost text-red-600" disabled={busy === a.id}
                      onClick={() => { if (window.confirm(`"${a.agency_name ?? 'Agentlik'}" üçün giriş bağlansın?`)) act(a.id, { action: 'suspend' }, 'Giriş bağlandı'); }}>
                      Girişi bağla
                    </button>
                  )}
                </div>
              )}

              <button type="button" onClick={() => setOpen(open === a.id ? null : a.id)} className="mt-3 text-xs font-medium text-brand-700 hover:underline">
                {open === a.id ? 'Komandanı gizlət' : `Komanda və fəaliyyət (${a.members.length} nəfər)`}
              </button>
              {open === a.id && (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-xs min-w-[520px]">
                    <thead>
                      <tr className="text-left text-slate-500 border-b border-slate-100">
                        <th className="py-1.5 pr-3 font-medium">Ad</th>
                        <th className="py-1.5 pr-3 font-medium">Son giriş</th>
                        <th className="py-1.5 pr-3 font-medium text-right">Təklif (30 gün)</th>
                        <th className="py-1.5 pr-3 font-medium text-right">Cəmi</th>
                        <th className="py-1.5 pr-3 font-medium">Son təklif</th>
                        <th className="py-1.5 font-medium text-right">Müştəri</th>
                      </tr>
                    </thead>
                    <tbody>
                      {a.members.map(m => (
                        <tr key={m.id} className="border-b border-slate-50 last:border-0">
                          <td className="py-1.5 pr-3">
                            <span className="text-ink">{m.name}</span>
                            <span className="text-slate-400">{m.role === 'owner' ? ' · rəhbər' : ''}</span>
                            {m.email && <span className="block text-slate-400 break-all">{m.email}</span>}
                          </td>
                          <td className="py-1.5 pr-3 text-slate-600">{m.lastSignIn ? azDate(m.lastSignIn) : 'heç vaxt'}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums text-ink">{m.offers30}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums text-slate-600">{m.offersTotal}</td>
                          <td className="py-1.5 pr-3 text-slate-600">{m.lastOfferAt ? azDate(m.lastOfferAt) : '—'}</td>
                          <td className="py-1.5 text-right tabular-nums text-slate-600">{m.clients}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {payFor === a.id && <PayForm agency={a} busy={busy === a.id} onSubmit={b => act(a.id, { action: 'pay', ...b }, 'Ödəniş qeydə alındı, giriş açıldı')} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PayForm({ agency, busy, onSubmit }: { agency: Agency; busy: boolean; onSubmit: (b: { tier: PlanTier; months: number; amount: number; note: string }) => void }) {
  const [tier, setTier]     = useState<PlanTier>(agency.plan_tier && agency.plan_tier in PLANS ? agency.plan_tier : 'growth');
  const [months, setMonths] = useState(1);
  const price               = PLANS[tier].price;
  const [amount, setAmount] = useState<string>(price != null ? String(price) : '');
  const [note, setNote]     = useState('');

  useEffect(() => { if (price != null) setAmount(String(price * months)); }, [tier, months, price]);

  return (
    <form
      className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:p-4 grid sm:grid-cols-4 gap-3"
      onSubmit={e => { e.preventDefault(); onSubmit({ tier, months, amount: Number(amount), note }); }}
    >
      <label className="block">
        <span className="label">Plan</span>
        <select value={tier} onChange={e => setTier(e.target.value as PlanTier)} className="input">
          {TIERS.map(t => <option key={t} value={t}>{PLANS[t].name}{PLANS[t].price != null ? ` — ${PLANS[t].price} ₼` : ''}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="label">Neçə ay</span>
        <input type="number" min={1} max={12} value={months} onChange={e => setMonths(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} className="input" />
      </label>
      <label className="block">
        <span className="label">Məbləğ (₼)</span>
        <input type="number" min={0} step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className="input" required />
      </label>
      <label className="block">
        <span className="label">Qeyd</span>
        <input value={note} onChange={e => setNote(e.target.value)} className="input" placeholder="Nağd, köçürmə…" />
      </label>
      <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Ödəniş müddət bitməmiş edilirsə, növbəti ay eyni gündən hesablanır; gecikibsə, bu gündən.
        </p>
        <button type="submit" className="btn btn-md btn-primary" disabled={busy}>Təsdiqlə</button>
      </div>
    </form>
  );
}
