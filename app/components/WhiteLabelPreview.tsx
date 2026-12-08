'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';

const COLORS = [
  { key: 'navy',     label: 'Tünd göy',       hex: '#1E3A8A' },
  { key: 'emerald',  label: 'Zümrüd yaşıl',   hex: '#047857' },
  { key: 'burgundy', label: 'Bordo',          hex: '#7F1D3A' },
  { key: 'gold',     label: 'Qara və qızılı', hex: '#1C1917', accent: '#9A6F1E' },
] as const;

type ColorKey = (typeof COLORS)[number]['key'];

const CATEGORIES = ['Hamısı', 'Maldiv', 'Dubay', 'Antalya', 'Avropa'] as const;
type Category = (typeof CATEGORIES)[number];

interface SampleOffer {
  id: string;
  cat: Exclude<Category, 'Hamısı'>;
  title: string;
  nights: number;
  period: string;
  price: string;
  short: string;
  about: string;
  included: string[];
  excluded: string[];
  notes: string[];
}

/** Sample offers only — nothing here is a real price or a real tour. */
const OFFERS: SampleOffer[] = [
  {
    id: 'maldiv', cat: 'Maldiv', title: 'Maldiv · Kandima Maldives', nights: 7, period: 'Fevral – aprel',
    price: '4 850', short: 'Uçuş, otel, hər şey daxil',
    about: 'Okean kənarında villa, sakit çimərlik və hər şey daxil qidalanma. Bal ayı və ailə istirahəti üçün uyğundur.',
    included: ['Bakı – Male – Bakı uçuşu', '7 gecə otel, hər şey daxil', 'Hava limanı – otel transferi (sürətli qayıq)', 'Tibbi sığorta'],
    excluded: ['Su təyyarəsi ilə transfer (istəyə görə)', 'Ekskursiyalar və SPA'],
    notes: ['Qiymət iki nəfərlik otaqda bir nəfər üçündür', 'Passportun etibarlılıq müddəti ən azı 6 ay olmalıdır'],
  },
  {
    id: 'dubay', cat: 'Dubay', title: 'Dubay · şəhər və çimərlik', nights: 5, period: 'Oktyabr – aprel',
    price: '1 450', short: 'Uçuş, 4★ otel, səhər yeməyi',
    about: 'Şəhər mərkəzinə yaxın otel, alış-veriş və çimərlik bir səfərdə. İlk dəfə Dubaya gedənlər üçün rahat seçimdir.',
    included: ['Bakı – Dubay – Bakı uçuşu', '5 gecə 4★ otel, səhər yeməyi', 'Hava limanı transferi', 'Tibbi sığorta'],
    excluded: ['Turist vergisi (oteldə ödənilir)', 'Səhra safarisi və Burc Xəlifə bileti'],
    notes: ['Azərbaycan vətəndaşları üçün viza tələb olunmur', 'Bayram günlərində qiymət dəyişə bilər'],
  },
  {
    id: 'dubay-ny', cat: 'Dubay', title: 'Dubay · Yeni il', nights: 4, period: '29 dekabr – 2 yanvar',
    price: '2 190', short: 'Uçuş, 5★ otel, bayram gecəsi',
    about: 'Yeni ili Dubayda qarşılayın: atəşfəşanlığa yaxın 5★ otel və bayram axşamı.',
    included: ['Bakı – Dubay – Bakı uçuşu', '4 gecə 5★ otel, səhər yeməyi', 'Hava limanı transferi', 'Tibbi sığorta'],
    excluded: ['Bayram şam yeməyi (istəyə görə)', 'Turist vergisi'],
    notes: ['Yerlərin sayı məhduddur', 'Bron üçün ilkin ödəniş tələb olunur'],
  },
  {
    id: 'antalya', cat: 'Antalya', title: 'Antalya · ailə istirahəti', nights: 7, period: 'May – oktyabr',
    price: '1 190', short: 'Uçuş, 5★ otel, hər şey daxil',
    about: 'Uşaqlar üçün aqua-park və mini-klubu olan 5★ otel, birinci xətt çimərlik.',
    included: ['Bakı – Antalya – Bakı uçuşu', '7 gecə 5★ otel, hər şey daxil', 'Qrup transferi', 'Tibbi sığorta'],
    excluded: ['Fərdi transfer', 'Ekskursiyalar'],
    notes: ['12 yaşa qədər uşaq üçün endirim var', 'Azərbaycan vətəndaşları üçün viza tələb olunmur'],
  },
  {
    id: 'praqa', cat: 'Avropa', title: 'Praqa və Vyana', nights: 6, period: 'Mart – noyabr',
    price: '1 690', short: 'Uçuş, 4★ otellər, qatar bileti',
    about: 'İki paytaxt bir səfərdə: Praqanın köhnə şəhəri və Vyananın sarayları, aralarında qatarla rahat yol.',
    included: ['Bakı – Praqa, Vyana – Bakı uçuşu', '6 gecə 4★ otel, səhər yeməyi', 'Praqa – Vyana qatar bileti', 'Tibbi sığorta'],
    excluded: ['Şengen vizası rüsumu', 'Muzey biletləri'],
    notes: ['Viza sənədlərinin hazırlanmasında kömək edirik', 'Müraciət səfərdən ən azı 30 gün əvvəl edilməlidir'],
  },
  {
    id: 'paris', cat: 'Avropa', title: 'Paris və Roma', nights: 8, period: 'Aprel – oktyabr',
    price: '2 390', short: 'Uçuş, 4★ otellər, daxili uçuş',
    about: 'Paris və Roma ilə tanışlıq: mərkəzdə otellər, şəhərlər arasında birbaşa uçuş.',
    included: ['Bakı – Paris, Roma – Bakı uçuşu', 'Paris – Roma uçuşu', '8 gecə 4★ otel, səhər yeməyi', 'Tibbi sığorta'],
    excluded: ['Şengen vizası rüsumu', 'Şəhər vergiləri'],
    notes: ['Viza sənədlərinin hazırlanmasında kömək edirik', 'Qiymət uçuş tarixinə görə dəyişə bilər'],
  },
];

/** Keep only what a host name may contain; never a scheme or path. */
function cleanDomain(v: string): string {
  return v.toLowerCase().replace(/^https?:\/\//, '').replace(/[^a-z0-9.-]/g, '').slice(0, 60);
}

/**
 * Enterprise card buttons + a live white-label preview: the agency types its
 * name, domain and colour and sees its own storefront — the page a customer
 * opens from the Instagram bio link, with offers by destination and details.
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
  const [domain, setDomain] = useState('turlar.silkwaytravel.az');
  const [color,  setColor]  = useState<ColorKey>('navy');

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [onClose]);

  const c      = COLORS.find(x => x.key === color)!;
  const shown  = name.trim() || 'Agentliyinizin adı';
  const host   = cleanDomain(domain) || 'turlar.agentliyiniz.az';

  return (
    <div
      className="fixed inset-0 z-[60] bg-ink/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog" aria-modal="true" aria-label="Şirkət vitrini: canlı nümunə"
    >
      <div className="bg-white w-full sm:max-w-5xl max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5">
          <div>
            <h3 className="font-semibold text-ink">Şirkət vitrininiz necə görünəcək?</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bu səhifənin linkini Instagram bio-ya qoyursunuz. Müştəri təklifləri istiqamət üzrə seçir, detallara baxır və WhatsApp-da yazır.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Bağla" className="p-1.5 -mr-1.5 rounded-lg text-slate-400 hover:text-ink hover:bg-slate-100">
            <Icon name="x" className="w-4 h-4" />
          </button>
        </div>

        <div className="grid md:grid-cols-[240px_1fr] gap-6 p-5 sm:p-6">
          {/* ── Settings ── */}
          <div className="space-y-4 md:sticky md:top-0 md:self-start">
            <label className="block">
              <span className="label">Agentlik adı</span>
              <input value={name} onChange={e => setName(e.target.value.slice(0, 40))} className="input" placeholder="SilkWay Travel" />
            </label>
            <label className="block">
              <span className="label">Şəxsi domen / bio link</span>
              <input value={domain} onChange={e => setDomain(cleanDomain(e.target.value))} className="input" placeholder="turlar.silkwaytravel.az" inputMode="url" />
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
              Müştəri səhifədə TourFlow adını görmür: yalnız sizin ad, domen və rəng.
            </p>
          </div>

          {/* ── Live storefront ── */}
          <div className="min-w-0">
            <Storefront name={shown} host={host} brand={c.hex} accent={'accent' in c ? c.accent : c.hex} />
            <p className="mt-2 text-[11px] text-slate-500 text-center">
              Nümunə görünüşdür: təkliflər və qiymətlər şərtidir. Real quraşdırma fərdi razılaşma ilə edilir.
            </p>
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

function Storefront({ name, host, brand, accent }: { name: string; host: string; brand: string; accent: string }) {
  const [cat,    setCat]    = useState<Category>('Hamısı');
  const [openId, setOpenId] = useState<string | null>(null);
  const [asked,  setAsked]  = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const initials = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const list     = cat === 'Hamısı' ? OFFERS : OFFERS.filter(o => o.cat === cat);
  const current  = OFFERS.find(o => o.id === openId) ?? null;
  const tint     = `${brand}14`;

  function show(id: string | null) {
    setOpenId(id);
    setAsked(false);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  return (
    <div ref={topRef} className="rounded-xl border border-slate-200 overflow-hidden shadow-[0_20px_50px_-28px_rgba(11,15,23,0.45)] scroll-mt-4">
      {/* Browser bar */}
      <div className="h-9 bg-slate-100 border-b border-slate-200 flex items-center gap-2 px-3">
        <span className="hidden sm:flex gap-1.5" aria-hidden>
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
          <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
        </span>
        <span className="flex-1 min-w-0 bg-white rounded-md px-2.5 py-1 text-[11px] text-slate-600 truncate flex items-center gap-1.5">
          <Icon name="lock" className="w-3 h-3 text-slate-400 flex-shrink-0" />
          <span className="truncate">https://{host}{current ? `/${current.id}` : ''}</span>
        </span>
      </div>

      {/* Agency header */}
      <div className="px-4 sm:px-5 py-4 text-white" style={{ background: brand }}>
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-sm font-bold flex-shrink-0">{initials}</span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold truncate">{name}</p>
            <p className="text-xs text-white/75">Səyahətinizi birlikdə planlayaq</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/85">
          <span className="inline-flex items-center gap-1.5"><Icon name="clock" className="w-3.5 h-3.5" />Hər gün 10:00 – 19:00</span>
          <span className="btn btn-sm btn-wa pointer-events-none ml-auto">
            <Icon name="message" className="w-3.5 h-3.5" />
            WhatsApp
          </span>
        </div>
      </div>

      <div className="p-4 sm:p-5 bg-slate-50 min-h-[360px]">
        {current ? (
          /* ── Offer detail ── */
          <div className="space-y-4">
            <button type="button" onClick={() => show(null)} className="inline-flex items-center gap-1 text-xs font-medium hover:underline" style={{ color: brand }}>
              <Icon name="back" className="w-3.5 h-3.5" />
              Bütün təkliflər
            </button>

            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
              <div>
                <span className="inline-block text-[11px] font-medium rounded-full px-2 py-0.5" style={{ background: tint, color: brand }}>{current.cat}</span>
                <h4 className="mt-1.5 font-semibold text-ink">{current.title}</h4>
                <p className="mt-1 text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1"><Icon name="moon" className="w-3.5 h-3.5" />{current.nights} gecə</span>
                  <span className="inline-flex items-center gap-1"><Icon name="calendar" className="w-3.5 h-3.5" />{current.period}</span>
                </p>
                <p className="mt-2 text-lg font-semibold tabular-nums" style={{ color: accent }}>
                  {current.price} ₼-dən <span className="text-xs font-normal text-slate-500">· nəfər üçün</span>
                </p>
              </div>

              <p className="text-sm text-slate-600 leading-relaxed">{current.about}</p>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-semibold text-ink mb-1.5">Paketə daxildir</p>
                  <ul className="space-y-1.5">
                    {current.included.map(t => (
                      <li key={t} className="flex gap-2 text-xs text-slate-600">
                        <Icon name="check" className="w-3.5 h-3.5 mt-px flex-shrink-0" style={{ color: brand }} />{t}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-semibold text-ink mb-1.5">Daxil deyil</p>
                  <ul className="space-y-1.5">
                    {current.excluded.map(t => (
                      <li key={t} className="flex gap-2 text-xs text-slate-500">
                        <Icon name="x" className="w-3.5 h-3.5 mt-px flex-shrink-0 text-slate-400" />{t}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="text-xs font-semibold text-ink mb-1">Qeydlər</p>
                <ul className="space-y-1 list-disc pl-4 text-xs text-slate-600">
                  {current.notes.map(t => <li key={t}>{t}</li>)}
                </ul>
              </div>

              <button type="button" onClick={() => setAsked(true)} className="btn btn-md btn-wa w-full">
                <Icon name="message" className="w-4 h-4" />
                WhatsApp ilə soruş
              </button>
              {asked && (
                <div className="rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 p-3 text-xs text-[#0B3D1E]">
                  <p className="font-medium mb-0.5">Müştərinin WhatsApp-da hazır mesajı:</p>
                  <p>Salam! «{current.title}, {current.nights} gecə» təklifi ilə maraqlanıram. Ətraflı məlumat verə bilərsiniz?</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ── Offer catalogue ── */
          <div className="space-y-3">
            <p className="text-sm font-semibold text-ink">Təkliflər</p>
            <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1" role="tablist" aria-label="İstiqamət">
              {CATEGORIES.map(k => {
                const on = k === cat;
                return (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setCat(k)}
                    className={`flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors ${on ? 'text-white border-transparent' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                    style={on ? { background: brand } : undefined}
                  >
                    {k}
                  </button>
                );
              })}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {list.map(o => (
                <div key={o.id} className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col">
                  <span className="self-start text-[11px] font-medium rounded-full px-2 py-0.5" style={{ background: tint, color: brand }}>{o.cat}</span>
                  <p className="mt-1.5 text-sm font-semibold text-ink">{o.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{o.nights} gecə · {o.period}</p>
                  <p className="mt-1 mb-3 text-xs text-slate-500">{o.short}</p>
                  <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold tabular-nums" style={{ color: accent }}>{o.price} ₼-dən</p>
                    <button type="button" onClick={() => show(o.id)} className="text-xs font-medium text-white rounded-md px-2.5 py-1.5 flex-shrink-0" style={{ background: brand }}>
                      Ətraflı bax
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="mt-4 text-[11px] text-center text-slate-400">{name} · {host}</p>
      </div>
    </div>
  );
}
