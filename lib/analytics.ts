import { RULES, binomUpper, compareRates } from './stats';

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

/**
 * Short plain-language findings. Every comparison is tested before it is said:
 * - "reliable": Fisher's exact test, Bonferroni-corrected for the number of
 *   groups we picked the extreme from, p < 0.05, ≥5 offers on each side;
 * - "trend": p < 0.20 with ≥3 offers — said only with "data is still thin";
 * - otherwise nothing is claimed.
 * Plain counts (who looked but did not answer) are facts and need no test.
 */
export function insights(input: {
  sources: GroupRow[]; dests: GroupRow[]; bands: GroupRow[]; timing: ReturnType<typeof viewTiming>; losses: LossBreakdown[]; k: Kpis;
}): string[] {
  const out: string[] = [];

  // facts first — most actionable
  const silent = input.losses.find(l => l.key === 'silent');
  if (silent && silent.count >= 2) {
    out.push(`${silent.count} müştəri təklifə baxıb, amma cavab verməyib — bu gün zəng etsəniz satış şansı ən yüksəkdir.`);
  }
  const warm = input.losses.find(l => l.key === 'warm');
  if (warm && warm.count >= 2) {
    out.push(`${warm.count} müştəri “maraqlanıram” deyib, amma oteli seçməyib — seçimi tamamlamaq üçün zəng edin.`);
  }

  // channels: best vs all other known channels
  const known = input.sources.filter(s => s.key !== 'unknown');
  const chEligible = known.filter(s => s.sent >= RULES.minPerGroupTrend);
  if (chEligible.length >= 2) {
    const best = [...chEligible].sort((a, b) => b.conversion - a.conversion || b.sent - a.sent)[0];
    const rest = known.filter(s => s !== best);
    const rSold = rest.reduce((t, s) => t + s.sold, 0), rSent = rest.reduce((t, s) => t + s.sent, 0);
    const cmp = compareRates(best.sold, best.sent, rSold, rSent, chEligible.length);
    const restPct = rSent ? Math.round((rSold / rSent) * 100) : 0;
    if (cmp.confidence === 'reliable' && best.conversion > restPct) {
      out.push(`Ən yaxşı satan kanal: ${best.label} — ${best.conversion}% (digər kanallar: ${restPct}%). Fərq etibarlıdır — reklam büdcəsini buna görə bölün.`);
    } else if (cmp.confidence === 'trend' && best.conversion > restPct) {
      out.push(`${best.label} kanalı öndə görünür (${best.conversion}%, digərləri ${restPct}%), amma data hələ azdır — qərar üçün daha çox təklif lazımdır.`);
    } else if (rSent + best.sent >= 30) {
      out.push('Kanallar arasında etibarlı fərq yoxdur — hazırda hamısı oxşar satır.');
    }
  }

  // destinations: easiest and hardest vs the rest
  const dEligible = input.dests.filter(d => d.sent >= RULES.minPerGroupTrend);
  if (dEligible.length >= 2) {
    const total = input.dests.reduce((t, d) => ({ sold: t.sold + d.sold, sent: t.sent + d.sent }), { sold: 0, sent: 0 });
    const vsRest = (d: GroupRow) => compareRates(d.sold, d.sent, total.sold - d.sold, total.sent - d.sent, dEligible.length);
    const sorted = [...dEligible].sort((a, b) => b.conversion - a.conversion);
    const best = sorted[0], worst = sorted[sorted.length - 1];
    const bc = vsRest(best), wc = vsRest(worst);
    const parts: string[] = [];
    if (bc.confidence === 'reliable') parts.push(`ən asan satılan istiqamət ${best.label} (${best.conversion}%)`);
    if (wc.confidence === 'reliable') parts.push(`ən çətini ${worst.label} (${worst.conversion}%)`);
    if (parts.length) {
      out.push(`${parts.join(', ')[0].toUpperCase()}${parts.join(', ').slice(1)} — fərq etibarlıdır.`);
    } else if (bc.confidence === 'trend' || wc.confidence === 'trend') {
      out.push(`${best.label} daha asan, ${worst.label} daha çətin satılır kimi görünür, amma data hələ azdır.`);
    }
  }

  // price bands: where "price is high" is most common
  const bEligible = input.bands.filter(b => b.sent >= RULES.minPerGroupTrend);
  if (bEligible.length >= 2) {
    const top = [...bEligible].sort((a, b) => pct(b.priceHigh, b.sent) - pct(a.priceHigh, a.sent))[0];
    const rest = input.bands.filter(b => b !== top);
    const rPH = rest.reduce((t, b) => t + b.priceHigh, 0), rSent = rest.reduce((t, b) => t + b.sent, 0);
    const cmp = compareRates(top.priceHigh, top.sent, rPH, rSent, bEligible.length);
    if (top.priceHigh > 0 && cmp.confidence === 'reliable') {
      out.push(`“Qiymət yüksəkdir” cavabı ${top.label} aralığında digərlərindən çoxdur (${pct(top.priceHigh, top.sent)}%) — bu aralıqda daha ucuz alternativ hazır saxlayın.`);
    } else if (top.priceHigh > 0 && cmp.confidence === 'trend') {
      out.push(`“Qiymət yüksəkdir” cavabı ${top.label} aralığında daha çox görünür (${pct(top.priceHigh, top.sent)}%), amma data hələ azdır.`);
    }
  }

  // timing: is one part of the day really busier than an even spread (¼ each)?
  const tTotal = input.timing.parts.reduce((t, p) => t + p.count, 0);
  if (tTotal >= 8) {
    const max = Math.max(...input.timing.parts.map(p => p.count));
    const tops = input.timing.parts.filter(p => p.count === max);
    const pv = binomUpper(max * tops.length, tTotal, tops.length / 4);
    const when = tops.map(p => `${p.label.toLowerCase()} (${p.range})`).join(' və ');
    if (tops.length < 4 && pv < RULES.alpha / 4) {
      out.push(`Müştərilər təklifləri ən çox ${when} saatlarında açır — mesajı bundan bir az əvvəl göndərin.`);
    } else if (tops.length < 4 && pv < RULES.trendAlpha) {
      out.push(`Təkliflər daha çox ${when} saatlarında açılır kimi görünür, amma data hələ azdır.`);
    }
  }

  return out.slice(0, 5);
}

export function delta(cur: number, prev: number): number | null {
  if (prev === 0) return cur > 0 ? null : 0;
  return Math.round(((cur - prev) / prev) * 100);
}
