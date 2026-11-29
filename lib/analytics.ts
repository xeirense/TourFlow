/**
 * Sales analytics for a travel agency, computed from its offers.
 * Pure functions — the page fetches rows, this turns them into numbers.
 *
 * Conversion = offers where the client picked a hotel ÷ offers sent
 * (the "quote-to-booking" rate travel agencies track).
 */

export interface AOffer {
  id: string;
  agency_id: string | null;
  client_id: string | null;
  client_name: string | null;
  destination: string;
  views_count: number | null;
  status: string | null;
  customer_response: string | null;
  created_at: string;
  last_viewed_at: string | null;
  expires_at: string | null;
  selected_hotel: string | null;
  parent_offer_id: string | null;
  hotels: { name: string; stars?: number; mealType?: string; price?: number; currency?: string }[] | null;
}

export const SOURCE_NAMES: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', referral: 'Tövsiyə', 'walk-in': 'Ofisə gəlib', other: 'Digər', unknown: 'Qeyd olunmayıb',
};

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);
const isSold = (o: AOffer) => o.status === 'selected';

/** The price that represents an offer: the chosen hotel, else the cheapest one (AZN only). */
export function offerPriceAzn(o: AOffer): number | null {
  const hs = (o.hotels ?? []).filter(h => (h.currency ?? 'AZN') === 'AZN' && typeof h.price === 'number' && h.price > 0);
  if (!hs.length) return null;
  const chosen = o.selected_hotel ? hs.find(h => h.name === o.selected_hotel) : undefined;
  return chosen?.price ?? Math.min(...hs.map(h => h.price as number));
}

export interface Kpis {
  sent: number; viewed: number; viewedPct: number; responded: number; respondedPct: number;
  sold: number; conversion: number; avgDeal: number | null; medianHoursToView: number | null;
}

export function kpis(rows: AOffer[]): Kpis {
  const sent = rows.length;
  const viewed = rows.filter(o => (o.views_count ?? 0) > 0).length;
  const responded = rows.filter(o => o.customer_response != null || isSold(o)).length;
  const sold = rows.filter(isSold).length;
  const soldPrices = rows.filter(isSold).map(offerPriceAzn).filter((p): p is number => p != null);
  const avgDeal = soldPrices.length ? Math.round(soldPrices.reduce((a, b) => a + b, 0) / soldPrices.length) : null;
  const hours = rows
    .filter(o => (o.views_count ?? 0) > 0 && o.last_viewed_at)
    .map(o => (new Date(o.last_viewed_at!).getTime() - new Date(o.created_at).getTime()) / 3_600_000)
    .filter(h => h >= 0)
    .sort((a, b) => a - b);
  const medianHoursToView = hours.length ? Math.round(hours[Math.floor(hours.length / 2)] * 10) / 10 : null;
  return {
    sent, viewed, viewedPct: pct(viewed, sent), responded, respondedPct: pct(responded, sent),
    sold, conversion: pct(sold, sent), avgDeal, medianHoursToView,
  };
}

export interface LossBreakdown { key: string; label: string; hint: string; count: number }

/** Why offers did not turn into a sale (each unsold offer counted once, most specific reason first). */
export function losses(rows: AOffer[], now = Date.now()): LossBreakdown[] {
  const unsold = rows.filter(o => !isSold(o));
  const bucket = { never: 0, silent: 0, warm: 0, price: 0, no: 0 };
  for (const o of unsold) {
    if (o.customer_response === 'price_high') bucket.price++;
    else if (o.customer_response === 'not_interested') bucket.no++;
    else if (o.customer_response === 'interested') bucket.warm++;
    else if ((o.views_count ?? 0) === 0) bucket.never++;
    else bucket.silent++;
  }
  void now;
  return [
    { key: 'never',  label: 'Heç açılmayıb',              hint: 'Link çatmayıb və ya müştəri soyuyub — xatırlatma mesajı göndərin', count: bucket.never },
    { key: 'silent', label: 'Baxıb, cavab verməyib',       hint: 'Maraq var — zəng etmək üçün ən yaxşı an',                          count: bucket.silent },
    { key: 'warm',   label: 'Maraqlanır, hələ seçməyib',  hint: 'Ən isti müştəri — seçimi tamamlamaq üçün zəng edin',              count: bucket.warm },
    { key: 'price',  label: '“Qiymət yüksəkdir”',          hint: 'Ucuz alternativ təklif göndərin',                                   count: bucket.price },
    { key: 'no',     label: '“Maraqlanmıram”',             hint: 'Səbəbi soruşun — istiqamət və ya tarix uyğun olmaya bilər',        count: bucket.no },
  ];
}

export interface GroupRow { key: string; label: string; sent: number; viewed: number; sold: number; conversion: number; avgPrice: number | null; priceHigh: number }

function group(rows: AOffer[], keyOf: (o: AOffer) => { key: string; label: string } | null): GroupRow[] {
  const m = new Map<string, GroupRow & { priceSum: number; priceN: number }>();
  for (const o of rows) {
    const k = keyOf(o);
    if (!k) continue;
    const g = m.get(k.key) ?? { key: k.key, label: k.label, sent: 0, viewed: 0, sold: 0, conversion: 0, avgPrice: null, priceHigh: 0, priceSum: 0, priceN: 0 };
    g.sent++;
    if ((o.views_count ?? 0) > 0) g.viewed++;
    if (isSold(o)) g.sold++;
    if (o.customer_response === 'price_high') g.priceHigh++;
    const p = offerPriceAzn(o);
    if (p != null) { g.priceSum += p; g.priceN++; }
    m.set(k.key, g);
  }
  return [...m.values()].map(({ priceSum, priceN, ...g }) => ({
    ...g, conversion: pct(g.sold, g.sent), avgPrice: priceN ? Math.round(priceSum / priceN) : null,
  }));
}

export function byDestination(rows: AOffer[]): GroupRow[] {
  return group(rows, o => {
    const d = (o.destination || 'Digər').split(',')[0].trim();
    return { key: d.toLowerCase(), label: d };
  }).sort((a, b) => b.sent - a.sent);
}

export function bySource(rows: AOffer[], sourceOf: (clientId: string | null) => string | null): GroupRow[] {
  return group(rows, o => {
    const s = sourceOf(o.client_id) ?? 'unknown';
    return { key: s, label: SOURCE_NAMES[s] ?? s };
  }).sort((a, b) => b.sent - a.sent);
}

export const PRICE_BANDS = [
  { key: 'b1', label: '1 000 ₼-dək',      min: 0,    max: 1000 },
  { key: 'b2', label: '1 000 – 2 000 ₼', min: 1000, max: 2000 },
  { key: 'b3', label: '2 000 – 3 000 ₼', min: 2000, max: 3000 },
  { key: 'b4', label: '3 000 ₼ və yuxarı', min: 3000, max: Infinity },
];

export function byPriceBand(rows: AOffer[]): GroupRow[] {
  const res = group(rows, o => {
    const p = offerPriceAzn(o);
    if (p == null) return null;
    const b = PRICE_BANDS.find(b => p >= b.min && p < b.max)!;
    return { key: b.key, label: b.label };
  });
  return PRICE_BANDS.map(b => res.find(r => r.key === b.key) ?? { key: b.key, label: b.label, sent: 0, viewed: 0, sold: 0, conversion: 0, avgPrice: null, priceHigh: 0 });
}

export interface HotelRow { name: string; offered: number; chosen: number; rate: number }

export function topHotels(rows: AOffer[], limit = 8): HotelRow[] {
  const m = new Map<string, HotelRow>();
  for (const o of rows) {
    for (const h of o.hotels ?? []) {
      if (!h.name) continue;
      const r = m.get(h.name) ?? { name: h.name, offered: 0, chosen: 0, rate: 0 };
      r.offered++;
      if (isSold(o) && o.selected_hotel === h.name) r.chosen++;
      m.set(h.name, r);
    }
  }
  return [...m.values()]
    .map(r => ({ ...r, rate: pct(r.chosen, r.offered) }))
    .sort((a, b) => b.chosen - a.chosen || b.offered - a.offered)
    .slice(0, limit);
}

/** When clients open offers (Baku time, UTC+4), from each offer's latest view. */
export function viewTiming(rows: AOffer[]) {
  const parts = [
    { key: 'night',   label: 'Gecə',    range: '00–06', count: 0 },
    { key: 'morning', label: 'Səhər',   range: '06–12', count: 0 },
    { key: 'day',     label: 'Gündüz',  range: '12–18', count: 0 },
    { key: 'evening', label: 'Axşam',   range: '18–24', count: 0 },
  ];
  const days = ['B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.', 'B.'].map(label => ({ label, count: 0 }));
  for (const o of rows) {
    if (!o.last_viewed_at || (o.views_count ?? 0) === 0) continue;
    const baku = new Date(new Date(o.last_viewed_at).getTime() + 4 * 3_600_000);
    parts[Math.floor(baku.getUTCHours() / 6)].count++;
    days[(baku.getUTCDay() + 6) % 7].count++;
  }
  return { parts, days };
}

export function repeatClients(rows: AOffer[]) {
  const m = new Map<string, { offers: number; sold: number }>();
  for (const o of rows) {
    const k = o.client_id ?? (o.client_name ? `name:${o.client_name.toLowerCase()}` : null);
    if (!k) continue;
    const r = m.get(k) ?? { offers: 0, sold: 0 };
    r.offers++; if (isSold(o)) r.sold++;
    m.set(k, r);
  }
  const all = [...m.values()];
  const repeat = all.filter(r => r.offers >= 2);
  return { clients: all.length, repeat: repeat.length, repeatSold: repeat.filter(r => r.sold > 0).length };
}

/** Short plain-language findings; only from groups with enough data to mean something. */
export function insights(input: {
  sources: GroupRow[]; dests: GroupRow[]; bands: GroupRow[]; timing: ReturnType<typeof viewTiming>; losses: LossBreakdown[]; k: Kpis;
}): string[] {
  const out: string[] = [];
  const MIN = 3;
  // most actionable first: people who looked but did not answer
  const silent = input.losses.find(l => l.key === 'silent');
  if (silent && silent.count >= 2) {
    out.push(`${silent.count} müştəri təklifə baxıb, amma cavab verməyib — bu gün zəng etsəniz satış şansı ən yüksəkdir.`);
  }
  const src = input.sources.filter(s => s.sent >= MIN && s.key !== 'unknown').sort((a, b) => b.conversion - a.conversion);
  if (src.length >= 2 && src[0].conversion > src[src.length - 1].conversion) {
    out.push(`Ən yaxşı satan kanal: ${src[0].label} — ${src[0].conversion}% dönüşüm (${src[src.length - 1].label}: ${src[src.length - 1].conversion}%). Reklam büdcəsini buna görə bölün.`);
  }
  const dst = input.dests.filter(d => d.sent >= MIN).sort((a, b) => b.conversion - a.conversion);
  if (dst.length >= 2) {
    out.push(`Ən asan satılan istiqamət: ${dst[0].label} (${dst[0].conversion}%). Ən çətini: ${dst[dst.length - 1].label} (${dst[dst.length - 1].conversion}%).`);
  }
  const ph = input.bands.filter(b => b.sent >= MIN).sort((a, b) => pct(b.priceHigh, b.sent) - pct(a.priceHigh, a.sent))[0];
  if (ph && ph.priceHigh > 0) {
    out.push(`“Qiymət yüksəkdir” cavabı ən çox ${ph.label} aralığındadır (${pct(ph.priceHigh, ph.sent)}%). Bu aralıqda daha ucuz alternativ hazır saxlayın.`);
  }
  const sortedT = [...input.timing.parts].sort((a, b) => b.count - a.count);
  const tTotal = input.timing.parts.reduce((s, p) => s + p.count, 0);
  if (tTotal >= MIN && sortedT[0].count > 0) {
    const tops = sortedT.filter(p => p.count === sortedT[0].count);
    const when = tops.map(p => `${p.label.toLowerCase()} (${p.range})`).join(' və ');
    out.push(`Müştərilər təklifləri ən çox ${when} saatlarında açır — mesajı bundan bir az əvvəl göndərin.`);
  }
  return out.slice(0, 4);
}

export function delta(cur: number, prev: number): number | null {
  if (prev === 0) return cur > 0 ? null : 0;
  return Math.round(((cur - prev) / prev) * 100);
}
