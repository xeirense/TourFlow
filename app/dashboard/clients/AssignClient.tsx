'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/app/components/Icon';
import { SOURCE_LABELS, type ClientSource } from '@/lib/types';

interface Person { id: string; name: string; clients?: number; unopened?: number }

interface Existing {
  id: string;
  name: string;
  assignedTo: string | null;
  assignedName: string | null;
}

/**
 * Owner / dispatcher: add an incoming lead and hand it to a manager.
 * The manager gets an e-mail (and Telegram when linked) and sees the client
 * as "Yeni" at the top of their list.
 */
export default function AssignClient({
  team, defaultOpen = false, compact = false,
}: { team: Person[]; defaultOpen?: boolean; compact?: boolean }) {
  const router = useRouter();
  const [open,      setOpen]      = useState(defaultOpen);
  const [fullName,  setFullName]  = useState('');
  const [phone,     setPhone]     = useState('');
  const [interest,  setInterest]  = useState('');
  const [source,    setSource]    = useState<ClientSource | ''>('');
  const [managerId, setManagerId] = useState('');
  const [note,      setNote]      = useState('');
  const [saving,    setSaving]    = useState(false);
  const [error,     setError]     = useState('');
  const [existing,  setExisting]  = useState<Existing | null>(null);
  const [done,      setDone]      = useState('');

  function reset() {
    setFullName(''); setPhone(''); setInterest(''); setSource(''); setManagerId(''); setNote('');
    setError(''); setExisting(null);
  }
  function close() { setOpen(false); reset(); }

  const managerName = (id: string) => (team.find(t => t.id === id)?.name ?? '').replace(/ \(siz\)$/, '');
  const isSelf = (id: string) => /\(siz\)$/.test(team.find(t => t.id === id)?.name ?? '');
  const doneText = (id: string) => isSelf(id) ? 'Müştəri sizin üzərinizə götürüldü' : `Müştəri ${managerName(id)} menecerinə təyin edildi`;
  const optionText = (t: Person) => {
    if (t.clients === undefined) return t.name;
    return `${t.name} (${t.clients} müştəri${t.unopened ? `, ${t.unopened} açılmayıb` : ''})`;
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setExisting(null);
    if (!fullName.trim()) { setError('Müştərinin adını yazın'); return; }
    if (!phone.trim())    { setError('Telefon nömrəsini yazın'); return; }
    if (!managerId)       { setError('Məsul meneceri seçin'); return; }
    setSaving(true);
    const res = await fetch('/api/clients/assign', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ fullName, phone, interest, source, managerId, note }),
    });
    const j = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.status === 409) {
      setExisting({ id: j.existingId, name: j.existingName, assignedTo: j.assignedTo ?? null, assignedName: j.assignedName ?? null });
      return;
    }
    if (!res.ok) { setError(j.error ?? 'Saxlanılmadı'); return; }
    setDone(doneText(managerId));
    close();
    router.refresh();
  }

  // The number is already a card: hand that card to the chosen manager instead
  async function reassignExisting() {
    if (!existing || !managerId) return;
    setSaving(true);
    const res = await fetch(`/api/clients/${existing.id}`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ assignedManagerId: managerId }),
    });
    setSaving(false);
    if (!res.ok) { const j = await res.json().catch(() => ({})); setError(j.error ?? 'Alınmadı'); return; }
    setDone(doneText(managerId));
    close();
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => { setDone(''); setOpen(true); }} className="btn btn-sm btn-primary">
        <Icon name="plus" className="w-3.5 h-3.5" strokeWidth={2} />
        {compact ? 'Müştəri təyin et' : 'Yeni müştəri təyin et'}
      </button>
      {done && (
        <span className="text-xs text-slate-600 inline-flex items-center gap-1">
          <Icon name="check" className="w-3.5 h-3.5 text-brand-600" /> {done}
        </span>
      )}

      {open && (
        <div className="fixed inset-0 bg-ink/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto">
          <form onSubmit={submit} className="bg-white rounded-2xl w-full max-w-md p-5 sm:p-6 space-y-4 border border-slate-200 shadow-2xl my-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-ink">Yeni müştəri təyin et</h2>
                <p className="text-xs text-slate-500 mt-0.5">Menecerə dərhal bildiriş gedəcək.</p>
              </div>
              <button type="button" onClick={close} className="btn btn-sm btn-ghost px-2" aria-label="Bağla">
                <Icon name="x" className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="ac-name">Müştərinin adı *</label>
                <input id="ac-name" className="input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Leyla Həsənova" autoFocus />
              </div>
              <div>
                <label className="label" htmlFor="ac-phone">Telefon nömrəsi *</label>
                <input id="ac-phone" type="tel" className="input" value={phone} onChange={e => { setPhone(e.target.value); setExisting(null); }} placeholder="050 123 45 67" />
                <p className="text-[11px] text-slate-400 mt-1">+994 avtomatik əlavə olunur</p>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="ac-interest">İstiqamət və qeyd</label>
              <input id="ac-interest" className="input" value={interest} onChange={e => setInterest(e.target.value)} placeholder="Antalya · 15–22 iyun · 2 böyük, 1 uşaq" />
            </div>

            <div>
              <p className="label">Mənbə</p>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(SOURCE_LABELS) as ClientSource[]).map(s => (
                  <button key={s} type="button" onClick={() => setSource(source === s ? '' : s)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      source === s ? 'bg-ink border-ink text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}>
                    {SOURCE_LABELS[s]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label" htmlFor="ac-manager">Məsul menecer *</label>
              <select id="ac-manager" className="input" value={managerId} onChange={e => setManagerId(e.target.value)}>
                <option value="">Seçin</option>
                {team.map(t => <option key={t.id} value={t.id}>{optionText(t)}</option>)}
              </select>
            </div>

            <div>
              <label className="label" htmlFor="ac-note">Əlavə qeyd</label>
              <textarea id="ac-note" rows={2} className="input h-auto py-2.5 resize-none" value={note} onChange={e => setNote(e.target.value)} placeholder="Axşam saatlarında zəng edin" />
            </div>

            {existing && (
              <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2.5 text-xs text-ink space-y-2">
                <p className="flex items-start gap-1.5">
                  <Icon name="info" className="w-4 h-4 text-brand-600 flex-shrink-0" />
                  <span>
                    Bu nömrə artıq bazada var: <strong className="font-medium">{existing.name}</strong>
                    {existing.assignedName
                      ? <> — hazırda <strong className="font-medium">{existing.assignedName}</strong> üzərindədir.</>
                      : ' — heç bir menecerə təyin olunmayıb.'}
                    {' '}Yeni kart yaradılmır.
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/dashboard/clients/${existing.id}`} className="btn btn-sm btn-secondary">Mövcud profili aç</Link>
                  {managerId && managerId !== existing.assignedTo && (
                    <button type="button" onClick={reassignExisting} disabled={saving} className="btn btn-sm btn-primary"
                      title={`${managerName(managerId)} menecerinə ötürüləcək`}>
                      Seçilmiş menecerə ötür
                    </button>
                  )}
                  {managerId && managerId === existing.assignedTo && (
                    <span className="text-slate-500 self-center">Seçilmiş menecer artıq bu müştəri ilə işləyir.</span>
                  )}
                </div>
              </div>
            )}

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={close} className="btn btn-md btn-ghost">Ləğv et</button>
              <button type="submit" disabled={saving} className="btn btn-md btn-primary">
                {saving ? 'Saxlanılır…' : 'Təyin et'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
