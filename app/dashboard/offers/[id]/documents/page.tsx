'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Icon, { type IconName } from '@/app/components/Icon';
import { WaIcon } from '@/app/dashboard/WhatsAppMsgButton';
import { PageTitle } from '@/app/components/AppHeader';
import UpgradeSection from '@/app/components/UpgradeSection';
import { VISA_CHECKLISTS, guessChecklist } from '@/lib/visa-checklists';
import { MEAL_LABELS } from '@/lib/types';

type DocType = 'contract' | 'receipt' | 'voucher' | 'visa';

interface Hotel { name: string; stars?: number; mealType?: string; price?: number; currency?: string }
interface Offer {
  id: string; client_name: string; client_phone: string | null; destination: string; date_range: string | null;
  nights: number | null; passengers: string | null; hotels: Hotel[]; selected_hotel: string | null;
}
interface DocRow { id: string; type: DocType; version: number; fields: Record<string, string>; created_at: string }

const META: Record<DocType, { title: string; desc: string; icon: IconName }> = {
  contract: { title: 'Müqavilə',               desc: 'Turist xidmətləri müqaviləsi — rekvizitlər, qiymət, avans, ləğvetmə şərtləri', icon: 'file' },
  receipt:  { title: 'Ödəniş qəbzi',           desc: 'Nağd, kart və ya köçürmə ilə qəbul edilən ödəniş üçün',                      icon: 'checkCircle' },
  voucher:  { title: 'Voucher',                desc: 'Otelə qeydiyyat üçün: otel, tarixlər, otaq, qidalanma, qonaqlar',            icon: 'bed' },
  visa:     { title: 'Viza sənədləri siyahısı', desc: 'Ölkəyə görə hazırlanmalı sənədlərin siyahısı',                             icon: 'globe' },
};
const ORDER: DocType[] = ['contract', 'receipt', 'voucher', 'visa'];

function hotelIndex(o: Offer) {
  const i = o.hotels.findIndex(h => h.name === o.selected_hotel);
  return String(i >= 0 ? i : 0);
}

function defaults(type: DocType, o: Offer): Record<string, string> {
  const h = o.hotels[parseInt(hotelIndex(o), 10)];
  switch (type) {
    case 'contract': return { client_full_name: o.client_name, passport_no: '', passport_expiry: '', birth_date: '', hotel_index: hotelIndex(o), travelers: o.passengers ?? '', total: '', deposit: '', currency: h?.currency ?? 'AZN', remaining_due: '' };
    case 'receipt':  return { payer_name: o.client_name, amount: '', currency: h?.currency ?? 'AZN', method: 'cash', paid_at: new Date().toLocaleDateString('az-AZ'), balance: '', purpose: '' };
    case 'voucher':  return { hotel_index: hotelIndex(o), room_type: '', meal: h?.mealType ?? '', check_in: o.date_range ?? '', check_out: '', travelers: o.passengers ?? '', traveler_names: o.client_name, booking_ref: '' };
    case 'visa':     return { country: guessChecklist(o.destination), client_full_name: o.client_name, traveler_names: o.client_name, extra: '' };
  }
}

export default function DocumentsPage() {
  const { id } = useParams<{ id: string }>();
  const [offer, setOffer]       = useState<Offer | null>(null);
  const [docs, setDocs]         = useState<DocRow[]>([]);
  const [allowed, setAllowed]   = useState<Record<string, boolean>>({});
  const [legalReady, setLegalReady] = useState(true);
  const [isOwner, setIsOwner]   = useState(false);
  const [error, setError]       = useState('');
  const [open, setOpen]         = useState<DocType | null>(null);
  const [form, setForm]         = useState<Record<string, string>>({});
  const [busy, setBusy]         = useState(false);
  const [msg, setMsg]           = useState('');

  const load = useCallback(async () => {
    const [r, lr] = await Promise.all([
      fetch(`/api/offers/${id}/documents`),
      fetch('/api/agency/legal').then(x => x.json()).catch(() => null),
    ]);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? 'Yüklənmədi'); return; }
    setOffer(j.offer); setDocs(j.documents); setAllowed(j.allowed);
    if (lr) { setIsOwner(!!lr.isOwner); setLegalReady(!!(lr.legal?.legal_name && lr.legal?.voen)); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const lastOf = useMemo(() => {
    const m: Partial<Record<DocType, DocRow>> = {};
    for (const d of docs) if (!m[d.type]) m[d.type] = d;
    return m;
  }, [docs]);

  function start(type: DocType) {
    if (!offer) return;
    setMsg('');
    setOpen(type);
    setForm({ ...defaults(type, offer), ...(lastOf[type]?.fields ?? {}) });
  }

  async function generate() {
    if (!open) return;
    setBusy(true); setMsg('');
    const r = await fetch(`/api/offers/${id}/documents`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: open, fields: form }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(j.error ?? 'Sənəd yaradılmadı'); return; }
    window.open(`/api/documents/${j.id}/pdf`, '_blank', 'noopener');
    setOpen(null);
    load();
  }

  async function share(docId: string) {
    const r = await fetch(`/api/documents/${docId}/share`, { method: 'POST' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? 'Link yaradılmadı'); return; }
    if (j.hasPhone) window.open(j.whatsapp, '_blank', 'noopener');
    else { await navigator.clipboard?.writeText(j.url).catch(() => {}); setMsg('Müştərinin nömrəsi yoxdur — link kopyalandı (7 gün etibarlıdır).'); }
  }

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const field = (k: string, label: string, ph = '', type = 'text') => (
    <div>
      <label className="label" htmlFor={`f-${k}`}>{label}</label>
      <input id={`f-${k}`} type={type} value={form[k] ?? ''} onChange={set(k)} placeholder={ph} className="input" />
    </div>
  );
  const hotelSelect = () => offer && offer.hotels.length > 0 && (
    <div>
      <label className="label" htmlFor="f-hotel">Otel</label>
      <select id="f-hotel" value={form.hotel_index ?? '0'} onChange={set('hotel_index')} className="input">
        {offer.hotels.map((h, i) => <option key={i} value={String(i)}>{h.name}{h.stars ? ` (${h.stars}*)` : ''}</option>)}
      </select>
    </div>
  );
  const textarea = (k: string, label: string, ph: string) => (
    <div className="sm:col-span-2">
      <label className="label" htmlFor={`f-${k}`}>{label}</label>
      <textarea id={`f-${k}`} value={form[k] ?? ''} onChange={set(k)} placeholder={ph} rows={3} className="input h-auto py-2.5 resize-none" />
    </div>
  );

  if (error) return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center">
      <p className="text-slate-500">{error}</p>
      <Link href="/dashboard" className="btn btn-sm btn-secondary mt-4">Təkliflərə qayıt</Link>
    </main>
  );
  if (!offer) return (
    <div className="py-24 flex justify-center"><span className="inline-block w-6 h-6 border-2 border-slate-300 border-t-ink rounded-full animate-spin" /></div>
  );

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-5">
      <PageTitle
        title="Sənədlər"
        subtitle={`${offer.client_name} · ${offer.destination}${offer.date_range ? ` · ${offer.date_range}` : ''}`}
        back={{ href: '/dashboard', label: 'Təkliflər' }}
      />

      {!legalReady && (
        <div className="card px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Icon name="info" className="w-4 h-4 text-brand-700 mt-0.5 flex-shrink-0" />
            <p className="text-sm text-slate-700">
              Müqavilə və qəbzdə agentliyin rekvizitləri görünsün deyə hüquqi adı və VÖEN-i doldurun.
              {!isOwner && ' Bunu agentlik rəhbəri edə bilər.'}
            </p>
          </div>
          {isOwner && <Link href="/dashboard/settings#senedler" className="btn btn-sm btn-secondary flex-shrink-0">Doldur</Link>}
        </div>
      )}

      {msg && <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">{msg}</div>}

      <div className="grid sm:grid-cols-2 gap-4">
        {ORDER.filter(t => allowed[t] !== false).map(t => {
          const last = lastOf[t];
          const ok = true;
          return (
            <section key={t} className="card p-5 flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-lg bg-slate-100 text-ink flex items-center justify-center flex-shrink-0">
                  <Icon name={META[t].icon} className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-semibold text-ink">{META[t].title}</h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{META[t].desc}</p>
                </div>
              </div>
              {last && (
                <p className="text-xs text-slate-500">
                  Son versiya: v{last.version} · {new Date(last.created_at).toLocaleDateString('az-AZ')}
                </p>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                {ok ? (
                  <>
                    <button onClick={() => start(t)} className="btn btn-sm btn-dark">
                      <Icon name={last ? 'edit' : 'plus'} className="w-3.5 h-3.5" />
                      {last ? 'Yenilə' : 'Hazırla'}
                    </button>
                    {last && (
                      <>
                        <a href={`/api/documents/${last.id}/pdf`} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary">
                          <Icon name="eye" className="w-3.5 h-3.5" /> PDF
                        </a>
                        <a href={`/api/documents/${last.id}/pdf?download=1`} className="btn btn-sm btn-secondary">
                          <Icon name="download" className="w-3.5 h-3.5" /> Yüklə
                        </a>
                        <button onClick={() => share(last.id)} className="btn btn-sm btn-wa">
                          <WaIcon /> WhatsApp ilə göndər
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <Link href="/dashboard/plan" className="btn btn-sm btn-secondary">
                    <Icon name="lock" className="w-3.5 h-3.5" /> Growth planından aktivdir
                  </Link>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <p className="text-xs text-slate-500">
        “WhatsApp ilə göndər” müştəriyə 7 gün etibarlı PDF linki göndərir. Hər yeniləmə yeni versiya kimi saxlanılır.
      </p>

      {ORDER.some(t => allowed[t] === false) && (
        <UpgradeSection
          canUpgrade={isOwner}
          items={ORDER.filter(t => allowed[t] === false).map(t => ({ icon: META[t].icon, title: META[t].title, desc: META[t].desc }))}
        />
      )}

      {open && (
        <div className="fixed inset-0 bg-ink/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label={META[open].title}>
          <div className="bg-white rounded-2xl w-full max-w-xl p-6 border border-slate-200 shadow-2xl my-4">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-semibold text-ink">{META[open].title}</h2>
              <button onClick={() => setOpen(null)} className="btn btn-sm btn-ghost px-2" aria-label="Bağla"><Icon name="x" className="w-4 h-4" /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {open === 'contract' && (<>
                {field('client_full_name', 'Müştərinin tam adı')}
                {field('passport_no', 'Passport nömrəsi', 'C01234567')}
                {field('passport_expiry', 'Passport etibarlıdır', '12.08.2030')}
                {field('birth_date', 'Doğum tarixi', '01.01.1990')}
                {hotelSelect()}
                {field('travelers', 'Səyahətçilər', '2 böyük, 1 uşaq')}
                {field('total', 'Ümumi məbləğ', '3780', 'number')}
                {field('deposit', 'Ödənilmiş avans', '1000', 'number')}
                <div>
                  <label className="label" htmlFor="f-currency">Valyuta</label>
                  <select id="f-currency" value={form.currency ?? 'AZN'} onChange={set('currency')} className="input">
                    <option value="AZN">AZN ₼</option><option value="USD">USD $</option><option value="EUR">EUR €</option>
                  </select>
                </div>
                {field('remaining_due', 'Qalığın son ödəniş tarixi', '01.06.2027')}
              </>)}
              {open === 'receipt' && (<>
                {field('payer_name', 'Ödəyən')}
                {field('amount', 'Məbləğ', '1000', 'number')}
                <div>
                  <label className="label" htmlFor="f-currency">Valyuta</label>
                  <select id="f-currency" value={form.currency ?? 'AZN'} onChange={set('currency')} className="input">
                    <option value="AZN">AZN ₼</option><option value="USD">USD $</option><option value="EUR">EUR €</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="f-method">Ödəniş üsulu</label>
                  <select id="f-method" value={form.method ?? 'cash'} onChange={set('method')} className="input">
                    <option value="cash">Nağd</option><option value="card">Bank kartı</option><option value="transfer">Bank köçürməsi</option>
                  </select>
                </div>
                {field('paid_at', 'Tarix', '29.11.2026')}
                {field('balance', 'Qalıq borc (varsa)', '0', 'number')}
                {textarea('purpose', 'Təyinat', `Tur paketi: ${offer.destination}`)}
              </>)}
              {open === 'voucher' && (<>
                {hotelSelect()}
                {field('room_type', 'Otaq tipi', 'Standart, dəniz mənzərəli')}
                <div>
                  <label className="label" htmlFor="f-meal">Qidalanma</label>
                  <select id="f-meal" value={form.meal ?? ''} onChange={set('meal')} className="input">
                    {Object.entries(MEAL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                {field('check_in', 'Giriş', '14.06.2027')}
                {field('check_out', 'Çıxış', '21.06.2027')}
                {field('booking_ref', 'Bron nömrəsi (otelin)', 'avtomatik')}
                {field('travelers', 'Səyahətçilər', '2 böyük, 1 uşaq')}
                {textarea('traveler_names', 'Qonaqların adları (hər sətirdə bir nəfər)', 'Ad Soyad')}
              </>)}
              {open === 'visa' && (<>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="f-country">Ölkə</label>
                  <select id="f-country" value={form.country ?? 'turkey'} onChange={set('country')} className="input">
                    {VISA_CHECKLISTS.map(c => <option key={c.key} value={c.key}>{c.country}</option>)}
                  </select>
                </div>
                {textarea('traveler_names', 'Səyahətçilər (hər sətirdə bir nəfər)', 'Ad Soyad')}
                {textarea('extra', 'Əlavə qeyd (istəyə görə)', 'Məs. bank çıxarışı son 6 ay üçün')}
              </>)}
            </div>
            {msg && <p className="text-sm text-red-600 mt-3">{msg}</p>}
            <div className="flex gap-2 mt-6">
              <button onClick={() => setOpen(null)} className="btn btn-md btn-secondary flex-1">Ləğv et</button>
              <button onClick={generate} disabled={busy} className="btn btn-md btn-primary flex-1">
                {busy ? 'Hazırlanır…' : 'PDF hazırla'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
