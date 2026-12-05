'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/app/components/Icon';

interface Person { id: string; name: string }

/** Owner: "Meneceri dəyiş" on a client row. */
export default function ReassignButton({
  clientId, clientName, current, team,
}: { clientId: string; clientName: string; current: string | null; team: Person[] }) {
  const router = useRouter();
  const [open,   setOpen]   = useState(false);
  const [to,     setTo]     = useState(current ?? '');
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  async function save() {
    if (!to || to === current) return;
    setSaving(true); setError('');
    const res = await fetch(`/api/clients/${clientId}`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ assignedManagerId: to }),
    });
    setSaving(false);
    if (!res.ok) { const j = await res.json().catch(() => ({})); setError(j.error ?? 'Alınmadı'); return; }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => { setTo(current ?? ''); setError(''); setOpen(true); }}
        className="btn btn-sm btn-ghost px-2" title="Meneceri dəyiş" aria-label={`${clientName}: meneceri dəyiş`}>
        <Icon name="users" className="w-4 h-4" />
      </button>
      {open && (
        <div className="fixed inset-0 bg-ink/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-3 sm:p-4"
          onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-4 border border-slate-200 shadow-2xl text-left">
            <div>
              <h2 className="font-semibold text-ink">Meneceri dəyiş</h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">{clientName} · yeni menecerə bildiriş gedəcək</p>
            </div>
            <select value={to} onChange={e => setTo(e.target.value)} className="input" aria-label="Məsul menecer">
              {!current && <option value="">Təyin olunmayıb</option>}
              {team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setOpen(false)} className="btn btn-md btn-ghost">Ləğv et</button>
              <button type="button" onClick={save} disabled={saving || !to || to === current} className="btn btn-md btn-primary">
                {saving ? 'Saxlanılır…' : 'Təyin et'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
