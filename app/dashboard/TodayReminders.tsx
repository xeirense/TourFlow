'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/app/components/Icon';

interface ReminderRow {
  id: string;
  text: string;
  kind: string;
  due_at: string;
  client_id: string;
  clients: { full_name: string; phone: string } | null;
}

/** A client the owner has just handed to this manager (not opened yet). */
export interface NewLeadRow {
  id: string;
  full_name: string;
  meta: string;        // phone · interest · source · "2 saat əvvəl" — formatted on the server
}

interface Props {
  reminders: ReminderRow[];
  newLeads?: NewLeadRow[];
}

/** Hot signals first: a chosen hotel, then a reply / price objection, then the rest. */
function weight(kind: string): number {
  if (kind.startsWith('price_high')) return 1;
  if (kind.startsWith('offer_no_reply')) return 2;
  if (kind.startsWith('offer_no_view')) return 3;
  return 4;
}

export default function TodayReminders({ reminders, newLeads = [] }: Props) {
  // Derived from props, so a server refresh (new assignment, new reminder) shows at once;
  // rows finished here are hidden until the server agrees.
  const [doneIds, setDoneIds] = useState<Set<string>>(() => new Set());
  const items = [...reminders].filter(r => !doneIds.has(r.id)).sort((a, b) => weight(a.kind) - weight(b.kind));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError]   = useState('');

  async function act(id: string, path: 'done' | 'snooze') {
    setBusyId(id); setError('');
    try {
      const res = await fetch(`/api/reminders/${id}/${path}`, { method: 'PATCH' });
      if (!res.ok) throw new Error();
      setDoneIds(prev => new Set(prev).add(id));
    } catch {
      setError('Alınmadı. Bir az sonra yenidən cəhd edin.');
    } finally {
      setBusyId(null);
    }
  }

  if (items.length === 0 && newLeads.length === 0) return null;

  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title flex items-center gap-2">
          <Icon name="bell" className="w-4 h-4 text-brand-600" />
          Bu gün
        </h2>
        <span className="text-xs text-slate-500 tabular-nums">{items.length + newLeads.length}</span>
      </div>
      {error && <p className="px-4 sm:px-5 pt-3 text-xs text-red-600">{error}</p>}
      <ul className="divide-y divide-slate-100">
        {newLeads.map(l => (
          <li key={`lead-${l.id}`} className="flex items-center gap-3 px-4 sm:px-5 py-3 bg-brand-50/40">
            <Link prefetch={false} href={`/dashboard/clients/${l.id}`} className="flex-1 min-w-0 group">
              <p className="text-sm text-ink leading-snug">
                <span className="pill pill-brand mr-1.5 align-middle">Yeni</span>
                Yeni müştəri təyin olundu: <span className="font-medium group-hover:underline">{l.full_name}</span>
              </p>
              {l.meta && <p className="text-xs text-slate-500 mt-0.5 truncate">{l.meta}</p>}
            </Link>
            <Link prefetch={false} href={`/create?clientId=${encodeURIComponent(l.id)}`} className="btn btn-sm btn-primary flex-shrink-0">
              <span className="hidden sm:inline">Təklif hazırla</span>
              <span className="sm:hidden">Təklif</span>
              <span aria-hidden>→</span>
            </Link>
          </li>
        ))}
        {items.map(r => {
          const phone  = r.clients?.phone?.replace(/\D/g, '');
          const waHref = phone ? `https://wa.me/${phone}` : null;
          return (
            <li key={r.id} className="flex items-center gap-3 px-4 sm:px-5 py-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-ink leading-snug">{r.text}</p>
                {r.clients && (
                  <Link
                    prefetch={false}
                    href={`/dashboard/clients/${r.client_id}`}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-brand-700 mt-0.5"
                  >
                    <Icon name="user" className="w-3 h-3" />
                    {r.clients.full_name}
                  </Link>
                )}
              </div>
              <button
                onClick={() => act(r.id, 'done')}
                disabled={busyId === r.id}
                className="btn btn-sm btn-secondary flex-shrink-0"
                title="Tamamlandı"
              >
                <Icon name="check" className="w-3.5 h-3.5" />
                Hazır
              </button>
              <ReminderMenu waHref={waHref} onSnooze={() => act(r.id, 'snooze')} disabled={busyId === r.id} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ReminderMenu({ waHref, onSnooze, disabled }: { waHref: string | null; onSnooze: () => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const item = 'w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-md transition-colors';
  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label="Digər əməliyyatlar"
        aria-expanded={open}
        disabled={disabled}
        className="btn btn-sm btn-ghost w-8 px-0"
      >
        <Icon name="more" className="w-4 h-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-48 bg-white border border-slate-200 rounded-lg shadow-lg p-1">
          {waHref && (
            <a href={waHref} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)}>
              <Icon name="message" className="w-4 h-4 text-slate-400" />
              WhatsApp-da yaz
            </a>
          )}
          <button type="button" className={item} onClick={() => { setOpen(false); onSnooze(); }}>
            <Icon name="clock" className="w-4 h-4 text-slate-400" />
            Sabaha keçir
          </button>
        </div>
      )}
    </div>
  );
}
