'use client';

import { useEffect, useState } from 'react';
import Icon from './Icon';

const COLORS = [
  { key: 'navy',     label: 'Tünd göy',     hex: '#1E3A8A' },
  { key: 'emerald',  label: 'Zümrüd yaşıl', hex: '#047857' },
  { key: 'burgundy', label: 'Bordo',        hex: '#7F1D3A' },
  { key: 'gold',     label: 'Qara və qızılı', hex: '#1C1917', accent: '#B8892D' },
] as const;

type ColorKey = (typeof COLORS)[number]['key'];

/** Keep only what a host name may contain; never a scheme or path. */
function cleanDomain(v: string): string {
  return v.toLowerCase().replace(/^https?:\/\//, '').replace(/[^a-z0-9.-]/g, '').slice(0, 60);
}

/**
 * Enterprise card buttons + a live white-label preview: the agency types its
 * name, domain and colour and sees the customer's offer page in its own brand.
 * Nothing is saved or sent — it is only a picture of the result.
 */
export default function EnterpriseActions({ contactHref }: { contactHref: string }) {
  const [open, setOpen] = useState(false);
  const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

  return (
    <>
      <div className="mt-5 flex flex-col gap-2">
        <a href={contactHref} {...ext} className="btn btn-md btn-dark w-full">Fərdi təklif al</a>
        <button type="button" onClick={() => setOpen(true)} className="btn btn-md btn-secondary w-full">
          <Icon name="eye" className="w-4 h-4" />
          Canlı nümunəyə bax
        </button>
      </div>
      {open && <PreviewDialog contactHref={contactHref} onClose={() => setOpen(false)} />}
    </>
  );
}

function PreviewDialog({ contactHref, onClose }: { contactHref: string; onClose: () => void }) {
  const [name,   setName]   = useState('SilkWay Travel');
  const [domain, setDomain] = useState('teklif.silkwaytravel.az');
  const [color,  setColor]  = useState<ColorKey>('navy');

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [onClose]);

  const c      = COLORS.find(x => x.key === color)!;
  const brand  = c.hex;
  const accent = 'accent' in c ? c.accent : c.hex;
  const shown  = name.trim() || 'Agentliyinizin adı';
  const host   = cleanDomain(domain) || 'teklif.agentliyiniz.az';
  const initials = shown.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div
      className="fixed inset-0 z-[60] bg-ink/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog" aria-modal="true" aria-label="White-label canlı nümunə"
    >
      <div className="bg-white w-full sm:max-w-4xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5">
          <div>
            <h3 className="font-semibold text-ink">Öz brendinizlə necə görünəcək?</h3>
            <p className="text-xs text-slate-500 mt-0.5">Adı, domeni və rəngi dəyişin — müştərinin gördüyü səhifə dərhal yenilənir.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Bağla" className="p-1.5 -mr-1.5 rounded-lg text-slate-400 hover:text-ink hover:bg-slate-100">
            <Icon name="x" className="w-4 h-4" />
          </button>
        </div>

        <div className="grid md:grid-cols-[260px_1fr] gap-6 p-5 sm:p-6">
          {/* ── Settings ── */}
          <div className="space-y-4">
            <label className="block">
              <span className="label">Agentlik adı</span>
              <input value={name} onChange={e => setName(e.target.value.slice(0, 40))} className="input" placeholder="SilkWay Travel" />
            </label>
            <label className="block">
              <span className="label">Şəxsi domen</span>
              <input value={domain} onChange={e => setDomain(cleanDomain(e.target.value))} className="input" placeholder="teklif.silkwaytravel.az" inputMode="url" />
            </label>
            <div>
              <span className="label">Brend rəngi</span>
              <div className="grid grid-cols-2 gap-2">
                {COLORS.map(x => (
                  <button
                    key={x.key}
                    type="button"
                    onClick={() => setColor(x.key)}
                    aria-pressed={color === x.key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs text-left transition-colors ${color === x.key ? 'border-ink ring-1 ring-ink' : 'border-slate-200 hover:border-slate-300'}`}
                  >
                    <span className="w-4 h-4 rounded-full flex-shrink-0 ring-1 ring-black/10" style={{ background: 'accent' in x ? `linear-gradient(135deg, ${x.hex} 50%, ${x.accent} 50%)` : x.hex }} />
                    {x.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              PDF sənədlərdə — müqavilə, voucher, qəbz — eyni ad, rəng və rekvizitləriniz olur.
            </p>
          </div>

          {/* ── Live preview ── */}
          <div className="min-w-0">
            <div className="rounded-xl border border-slate-200 overflow-hidden shadow-[0_20px_50px_-28px_rgba(11,15,23,0.45)]">
              <div className="h-9 bg-slate-100 border-b border-slate-200 flex items-center gap-2 px-3">
                <span className="hidden sm:flex gap-1.5" aria-hidden>
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                </span>
                <span className="flex-1 min-w-0 bg-white rounded-md px-2.5 py-1 text-[11px] text-slate-600 truncate flex items-center gap-1.5">
                  <Icon name="lock" className="w-3 h-3 text-slate-400 flex-shrink-0" />
                  https://{host}/maldiv-2026
                </span>
              </div>

              <div className="px-4 py-3 flex items-center gap-2.5 text-white" style={{ background: brand }}>
                <span className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-[11px] font-bold flex-shrink-0">{initials}</span>
                <span className="font-semibold text-sm truncate">{shown}</span>
              </div>

              <div className="p-4 sm:p-5 bg-slate-50 space-y-3">
                <div>
                  <p className="text-xs text-slate-500">Leyla xanım üçün hazırlanıb</p>
                  <p className="font-semibold text-ink">Maldiv adaları · 7 gecə</p>
                  <p className="text-xs text-slate-500">12–19 fevral · 2 böyük</p>
                </div>
                {[
                  { h: 'Kandima Maldives',   s: '5★ · Hər şey daxil',  p: '4 850 ₼' },
                  { h: 'Sun Siyam Olhuveli', s: '4★ · Səhər yeməyi', p: '3 920 ₼' },
                ].map((o, i) => (
                  <div key={o.h} className="bg-white rounded-lg border border-slate-200 p-3 flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{o.h}</p>
                      <p className="text-xs text-slate-500">{o.s}</p>
                    </div>
                    <p className="text-sm font-semibold tabular-nums" style={{ color: i === 0 ? accent : undefined }}>{o.p}</p>
                    <span className="text-xs font-medium text-white rounded-md px-2.5 py-1.5 flex-shrink-0" style={{ background: brand }}>Seçirəm</span>
                  </div>
                ))}
                <span className="btn btn-md btn-wa w-full pointer-events-none">
                  <Icon name="message" className="w-4 h-4" />
                  WhatsApp ilə göndər
                </span>
                <p className="text-[11px] text-center text-slate-400">{shown} · {host}</p>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 text-center">Nümunə görünüşdür. Real quraşdırma fərdi razılaşma ilə edilir.</p>
          </div>
        </div>

        <div className="px-5 sm:px-6 pb-5 sm:pb-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-md btn-ghost">Bağla</button>
          <a href={contactHref} target="_blank" rel="noopener noreferrer" className="btn btn-md btn-primary">Fərdi təklif al</a>
        </div>
      </div>
    </div>
  );
}
