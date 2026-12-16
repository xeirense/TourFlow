'use client';

import { Fragment, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Icon from '@/app/components/Icon';
import CopyButton from './CopyButton';
import WhatsAppMsgButton from './WhatsAppMsgButton';
import OfferMenu from './OfferMenu';

import { OFFER_STATUS, EXTRA_FILTERS, OFFER_PERIODS, OFFER_LIST_LIMIT, DEFAULT_OFFER_PERIOD, type OfferStatusKey, type OfferPeriodKey } from './offer-status';

/** One offer as the list shows it; dates are formatted on the server. */
export interface BoardOffer {
  id: string;
  clientName: string;
  destination: string;
  dateRange: string;
  nights: number;
  hotelsCount: number;
  hotelLabel: string | null;
  created: string;
  group: string;         // day heading: "Bu gün", "Dünən", "Son 7 gün", month
  seen: string;          // "Son baxış 2 saat əvvəl" / "Hələ açılmayıb" / "Müddəti bitib"
  seenMuted: boolean;
  expiresSoon: string | null;
  isAlternative: boolean;
  customerNote: string | null;
  sender: string | null;
  clientPhone: string | null;
  status: Exclude<OfferStatusKey, '' | 'contact' | 'open' | 'price_high'>;
  contact: boolean;
  pill: { label: string; tone: 'strong' | 'brand' | 'viewed' | 'warning' | 'neutral' | 'muted' };
  priceHigh: boolean;
  bucket: 'open' | 'price_high' | null;
}

interface Team { id: string; name: string }

export default function OffersBoard({
  title, offers, siteUrl, waNumber, canAltOffer, initialStatus, team, manager, period, limitHit,
}: {
  title: string;
  offers: BoardOffer[];
  siteUrl: string;
  waNumber: string;
  canAltOffer: boolean;
  initialStatus: OfferStatusKey;
  team?: Team[];          // owner with a team: manager select
  manager?: string;
  period: OfferPeriodKey;
  limitHit: boolean;      // the newest OFFER_LIST_LIMIT offers were loaded, older ones were not
}) {
  const [status, setStatus] = useState<OfferStatusKey>(initialStatus);
  const [pending, startTransition] = useTransition();
  const router   = useRouter();
  const pathname = usePathname();
  const params   = useSearchParams();

  const counts: Record<string, number> = { '': offers.length, contact: 0, waiting: 0, viewed: 0, responded: 0, selected: 0 };
  for (const o of offers) { counts[o.status]++; if (o.contact) counts.contact++; }
  const extra = EXTRA_FILTERS.find(f => f.key === status);
  const shown = status === '' ? offers
              : status === 'contact' ? offers.filter(o => o.contact)
              : extra ? offers.filter(o => o.bucket === status)
              : offers.filter(o => o.status === status);

  // Status is filtered here, on the loaded list: no reload, no jump to the top.
  // The URL keeps it, so a refresh or a shared link opens the same view.
  function pickStatus(key: OfferStatusKey) {
    setStatus(key);
    const p = new URLSearchParams(params.toString());
    if (key) p.set('s', key); else p.delete('s');
    const q = p.toString();
    window.history.replaceState(null, '', q ? `${pathname}?${q}` : pathname);
  }

  // A different manager or period needs other rows from the server; keep the scroll position.
  function reload(key: 'm' | 'p', value: string, isDefault: boolean) {
    const p = new URLSearchParams(params.toString());
    if (!isDefault) p.set(key, value); else p.delete(key);
    if (status) p.set('s', status); else p.delete('s');
    const q = p.toString();
    startTransition(() => router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false }));
  }
  const pickManager = (id: string) => reload('m', id, !id);
  const pickPeriod  = (key: string) => reload('p', key, key === DEFAULT_OFFER_PERIOD);
  const periodLabel = OFFER_PERIODS.find(p => p.key === period)?.label ?? '';

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap flex-1">
          {OFFER_STATUS.map(s => (
            <button
              key={s.key || 'all'}
              type="button"
              onClick={() => pickStatus(s.key)}
              aria-pressed={status === s.key}
              className={`chip flex-shrink-0 ${status === s.key ? 'chip-active' : ''}`}
            >
              {s.label}
              {s.key === 'contact' && counts.contact > 0 && <span className="tabular-nums opacity-70">{counts.contact}</span>}
            </button>
          ))}
        </div>
        {extra && (
          <button type="button" onClick={() => pickStatus('')} className="chip chip-active flex-shrink-0" aria-label={`${extra.label} filtrini sil`}>
            {extra.label}
            <Icon name="x" className="w-3.5 h-3.5" />
          </button>
        )}
        <select
          value={period}
          onChange={e => pickPeriod(e.target.value)}
          aria-label="Dövr"
          className="input h-9 text-sm sm:w-40 flex-shrink-0"
        >
          {OFFER_PERIODS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        {team && team.length > 1 && (
          <select
            value={manager ?? ''}
            onChange={e => pickManager(e.target.value)}
            aria-label="Menecer"
            className="input h-9 text-sm sm:w-52 flex-shrink-0"
          >
            <option value="">Bütün menecerlər</option>
            {team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
      </div>

      <section className={`card-lg overflow-hidden transition-opacity ${pending ? 'opacity-60' : ''}`}>
        <div className="card-head">
          <h2 className="card-title">{title}</h2>
          <span className="text-xs text-slate-500 tabular-nums">{shown.length} təklif</span>
        </div>

        {shown.length === 0 ? (
          offers.length > 0 || manager || period !== 'all' ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              <p>
                {status === 'contact' ? 'Hazırda əlaqə gözləyən müştəri yoxdur'
                  : offers.length === 0 ? `${periodLabel} ərzində təklif yoxdur`
                  : 'Bu filtrə uyğun təklif yoxdur'}
              </p>
              {offers.length === 0 && period !== 'all' && (
                <button type="button" onClick={() => pickPeriod('all')} className="mt-2 text-brand-600 hover:underline">Bütün təklifləri göstər</button>
              )}
            </div>
          ) : (
            <div className="px-5 py-16 text-center">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Icon name="inbox" className="w-6 h-6" />
              </div>
              <p className="text-ink font-medium text-sm mt-4">Hələ təklif göndərməmisiniz</p>
              <p className="text-slate-500 text-sm mt-1">İlk təklifi yaradın və linki müştəriyə WhatsApp-la göndərin.</p>
              <Link href="/create" className="btn btn-md btn-primary mt-5">
                <Icon name="plus" className="w-4 h-4" strokeWidth={2} />
                Yeni təklif
              </Link>
            </div>
          )
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((o, i) => (
              <Fragment key={o.id}>
                {(i === 0 || shown[i - 1].group !== o.group) && (
                  <li className="px-4 sm:px-5 py-1.5 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{o.group}</li>
                )}
                <OfferRow o={o} siteUrl={siteUrl} waNumber={waNumber} canAltOffer={canAltOffer} />
              </Fragment>
            ))}
          </ul>
        )}
        {limitHit && (
          <p className="px-5 py-3 border-t border-slate-100 text-xs text-slate-500">
            Ən son {OFFER_LIST_LIMIT} təklif göstərilir. Daha köhnələri üçün dövrü qısaldın və ya müştəri kartından baxın.
          </p>
        )}
      </section>
    </>
  );
}

// Status colours carry one meaning each (docs/design-system.md)
const PILL: Record<BoardOffer['pill']['tone'], string> = {
  strong:  'status status-selected',   // otel seçib
  brand:   'status status-sold',       // maraqlanır
  viewed:  'status status-viewed',     // baxılıb
  warning: 'status status-waiting',    // qiymət yüksəkdir
  neutral: 'status status-sent',
  muted:   'status status-sent',       // gözlənilir / maraqlanmır
};

function OfferRow({ o, siteUrl, waNumber, canAltOffer }: { o: BoardOffer; siteUrl: string; waNumber: string; canAltOffer: boolean }) {
  const offerUrl = `${siteUrl}/offer/${o.id}`;
  return (
    <li className="px-4 sm:px-5 py-4 hover:bg-slate-50/60 transition-colors">
      <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-6">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-ink text-sm">{o.clientName}</span>
            <span className="text-slate-300">/</span>
            <span className="text-sm text-slate-600">{o.destination}</span>
            {o.isAlternative && <span className="pill pill-neutral">Alternativ</span>}
          </div>

          <div className="flex items-center gap-x-4 gap-y-1 mt-1.5 flex-wrap text-xs text-slate-500">
            {o.dateRange && (
              <span className="inline-flex items-center gap-1">
                <Icon name="calendar" className="w-3.5 h-3.5 text-slate-400" />
                {o.dateRange}
              </span>
            )}
            {o.hotelLabel && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <Icon name="bed" className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <span className="truncate max-w-[220px] sm:max-w-[260px]">{o.hotelLabel}</span>
              </span>
            )}
            <span>Göndərilib {o.created}</span>
            {o.sender && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <Icon name="user" className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <span className="truncate max-w-[180px]">{o.sender}</span>
              </span>
            )}
          </div>

          {o.customerNote && (
            <p className="mt-2 text-xs text-slate-600 border-l-2 border-brand-300 pl-2.5 max-w-lg line-clamp-2">
              <span className="text-slate-400">Müştərinin qeydi: </span>
              {o.customerNote}
            </p>
          )}
        </div>

        <div className="md:w-56 flex-shrink-0 min-w-0">
          <span className={`${PILL[o.pill.tone]} max-w-full`}>
            <span className="truncate">{o.pill.label}</span>
          </span>
          <p className="text-xs text-slate-500 mt-1">
            <span className={o.seenMuted ? 'text-slate-400' : ''}>{o.seen}</span>
            {o.expiresSoon && <span className="text-slate-400"> · {o.expiresSoon}</span>}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <WhatsAppMsgButton
            clientName={o.clientName}
            destination={o.destination}
            dateRange={o.dateRange}
            nights={o.nights}
            hotelsCount={o.hotelsCount}
            offerLink={offerUrl}
            clientPhone={o.clientPhone ?? undefined}
            waNumber={waNumber}
          />
          <CopyButton url={offerUrl} />
          <OfferMenu
            offerId={o.id}
            previewUrl={`${offerUrl}?preview=1`}
            showAlternative={canAltOffer && o.priceHigh}
          />
        </div>
      </div>
    </li>
  );
}
