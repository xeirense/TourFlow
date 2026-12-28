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
  date_range?: string | null;     // "dd.mm.yyyy – dd.mm.yyyy (N gecə)", may be empty
  passengers?: string | null;     // "2 böyük, 1 uşaq (3–12)"
  hotels: { name: string; stars?: number; mealType?: string; price?: number; currency?: string; priceType?: 'per_person' | 'total' }[] | null;
}

export const SOURCE_NAMES: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', call: 'Zəng', referral: 'Tövsiyə', 'walk-in': 'Ofis', other: 'Digər', unknown: 'Bilinmir',
};

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);
const isSold = (o: AOffer) => o.status === 'selected';

/**
 * The price per adult that represents an offer: the chosen hotel, else the
 * cheapest one (AZN only). A price for the whole group is divided by the adults.
 * A hotel chosen in another currency has no AZN price.
 */
export function offerPriceAzn(o: AOffer): number | null {
  const priced = (o.hotels ?? []).filter(h => typeof h.price === 'number' && h.price > 0);
  const isAzn = (h: typeof priced[number]) => (h.currency ?? 'AZN') === 'AZN';
  const perAdult = (h: typeof priced[number]) => (h.priceType === 'total' ? h.price! / adultsOf(o.passengers) : h.price!);
  const chosen = o.selected_hotel ? priced.find(h => h.name === o.selected_hotel) : undefined;
  if (chosen) return isAzn(chosen) ? perAdult(chosen) : null;
  const azn = priced.filter(isAzn);
  return azn.length ? Math.min(...azn.map(perAdult)) : null;
}

/** Middle value of a sorted list; the mean of the two middle ones when the count is even. */
function median(sorted: number[]): number | null {
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Midnight UTC of the Baku calendar day (UTC+4) an offer was sent on. */
function bakuDay(iso: string | Date): number {
  const d = new Date(new Date(iso).getTime() + 4 * 3_600_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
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
  const medHours = median(hours);
  const medianHoursToView = medHours != null ? Math.round(medHours * 10) / 10 : null;
  return {
    sent, viewed, viewedPct: pct(viewed, sent), responded, respondedPct: pct(responded, sent),
    sold, conversion: pct(sold, sent), avgDeal, medianHoursToView,
  };
}

export interface LossBreakdown { key: string; label: string; count: number; active: number; expired: number }

/** Why offers did not turn into a sale. Each unsold offer is counted once, so the counts add up to all unsold offers. */
export function losses(rows: AOffer[], now = Date.now()): LossBreakdown[] {
  const list = [
    { key: 'never',  label: 'Heç açılmayıb' },
    { key: 'silent', label: 'Baxıb, cavab verməyib' },
    { key: 'warm',   label: '“Maraqlanıram” deyib, otel seçməyib' },
    { key: 'price',  label: '“Qiymət yüksəkdir”' },
    { key: 'no',     label: '“Maraqlanmıram”' },
  ].map(x => ({ ...x, count: 0, active: 0, expired: 0 }));
  const by = Object.fromEntries(list.map(x => [x.key, x]));
  for (const o of rows) {
    if (isSold(o)) continue;
    const b = o.customer_response === 'price_high' ? by.price
            : o.customer_response === 'not_interested' ? by.no
            : o.customer_response === 'interested' ? by.warm
            : (o.views_count ?? 0) === 0 ? by.never : by.silent;
    b.count++;
    if (o.expires_at && new Date(o.expires_at).getTime() < now) b.expired++; else b.active++;
  }
  return list;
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
  const NOT_SURE = ' Fərq hələ etibarlı deyil.';

  // plain counts first — they need no test
  const silent = input.losses.find(l => l.key === 'silent');
  if (silent && silent.count > 0) {
    out.push(`${silent.count} təklifə baxılıb, cavab verilməyib${silent.active < silent.count ? ` (${silent.active}-nin müddəti bitməyib)` : ''}.`);
  }
  const warm = input.losses.find(l => l.key === 'warm');
  if (warm && warm.count > 0) {
    out.push(`${warm.count} müştəri “maraqlanıram” deyib, otel seçməyib.`);
  }

  // channels: best vs all other known channels
  const known = input.sources.filter(s => s.key !== 'unknown');
  const chEligible = known.filter(s => s.sent >= RULES.minPerGroupTrend);
  if (chEligible.length >= 2) {
    const best = [...chEligible].sort((a, b) => b.conversion - a.conversion || b.sent - a.sent)[0];
    const rest = known.filter(s => s !== best);
    const rSold = rest.reduce((t, s) => t + s.sold, 0), rSent = rest.reduce((t, s) => t + s.sent, 0);
    const cmp = compareRates(best.sold, best.sent, rSold, rSent, chEligible.length);
    const restPct = pct(rSold, rSent);
    const fact = `${best.label}: ${best.sent} təklif, ${best.sold} satış (${best.conversion}%). Digər kanallarda: ${rSent} təklif, ${rSold} satış (${restPct}%).`;
    if (cmp.confidence === 'reliable' && best.conversion > restPct) {
      out.push(`Ən çox satan kanal — ${fact} Fərq etibarlıdır.`);
    } else if (cmp.confidence === 'trend' && best.conversion > restPct) {
      out.push(`${fact}${NOT_SURE}`);
    } else if (rSent + best.sent >= 30) {
      out.push(`Kanalların satış faizi bir-birinə yaxındır, fərq etibarlı deyil: ${chEligible.slice(0, 3).map(c => `${c.label} ${c.conversion}%`).join(', ')}.`);
    }
  }

  // destinations: highest and lowest vs the rest
  const dEligible = input.dests.filter(d => d.sent >= RULES.minPerGroupTrend);
  if (dEligible.length >= 2) {
    const total = input.dests.reduce((t, d) => ({ sold: t.sold + d.sold, sent: t.sent + d.sent }), { sold: 0, sent: 0 });
    const vsRest = (d: GroupRow) => compareRates(d.sold, d.sent, total.sold - d.sold, total.sent - d.sent, dEligible.length);
    const sorted = [...dEligible].sort((a, b) => b.conversion - a.conversion);
    const best = sorted[0], worst = sorted[sorted.length - 1];
    const bc = vsRest(best), wc = vsRest(worst);
    const f = (d: GroupRow) => `${d.label} (${d.sent} təklif, ${d.sold} satış, ${d.conversion}%)`;
    const parts: string[] = [];
    if (bc.confidence === 'reliable') parts.push(`ən çox satan ${f(best)}`);
    if (wc.confidence === 'reliable') parts.push(`ən az satan ${f(worst)}`);
    if (parts.length) {
      const t = `İstiqamətlər: ${parts.join(', ')}.`;
      out.push(`${t} Fərq etibarlıdır.`);
    } else if ((bc.confidence === 'trend' || wc.confidence === 'trend') && best.conversion > worst.conversion) {
      out.push(`İstiqamətlər: ən çox satan ${f(best)}, ən az satan ${f(worst)}.${NOT_SURE}`);
    }
  }

  // price bands: where "price is high" is most common
  const bEligible = input.bands.filter(b => b.sent >= RULES.minPerGroupTrend);
  if (bEligible.length >= 2) {
    const top = [...bEligible].sort((a, b) => pct(b.priceHigh, b.sent) - pct(a.priceHigh, a.sent))[0];
    const rest = input.bands.filter(b => b !== top);
    const rPH = rest.reduce((t, b) => t + b.priceHigh, 0), rSent = rest.reduce((t, b) => t + b.sent, 0);
    const cmp = compareRates(top.priceHigh, top.sent, rPH, rSent, bEligible.length);
    const fact = `“Qiymət yüksəkdir” cavabı ən çox ${top.label} aralığındadır: ${top.sent} təklifdə ${top.priceHigh} dəfə (${pct(top.priceHigh, top.sent)}%). Digər aralıqlarda: ${rSent} təklifdə ${rPH} dəfə (${pct(rPH, rSent)}%).`;
    if (top.priceHigh > 0 && cmp.confidence === 'reliable') out.push(`${fact} Fərq etibarlıdır.`);
    else if (top.priceHigh > 0 && cmp.confidence === 'trend') out.push(`${fact}${NOT_SURE}`);
  }

  // timing: is one part of the day really busier than an even spread (¼ each)?
  const tTotal = input.timing.parts.reduce((t, p) => t + p.count, 0);
  if (tTotal >= 8) {
    const max = Math.max(...input.timing.parts.map(p => p.count));
    const tops = input.timing.parts.filter(p => p.count === max);
    const pv = binomUpper(max * tops.length, tTotal, tops.length / 4);
    const when = tops.map(p => `${p.label.toLowerCase()} (${p.range})`).join(' və ');
    const fact = `Təkliflər ən çox ${when} saatlarında açılıb: ${tTotal} baxışdan ${max * tops.length}.`;
    if (tops.length < 4 && pv < RULES.alpha / 4) out.push(`${fact} Fərq etibarlıdır.`);
    else if (tops.length < 4 && pv < RULES.trendAlpha) out.push(`${fact}${NOT_SURE}`);
  }

  return out.slice(0, 5);
}

export function delta(cur: number, prev: number): number | null {
  if (prev === 0) return cur > 0 ? null : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

// ─── Booking window and season (from the trip dates written in the offer) ─────

const MONTH_WORDS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];

function utcDate(y: number, mo: number, d: number): Date | null {
  const date = new Date(Date.UTC(y, mo, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo && date.getUTCDate() === d ? date : null;
}

/**
 * First date of a trip, as UTC midnight; null if absent or invalid. Reads
 * "12.06.2027 – 19.06.2027 (7 gecə)" (the offer form) and "14–21 iyun",
 * "28 dekabr – 4 yanvar 2027" (typed by hand). Without a year, the first such
 * day on or after the day the offer was sent (`sentIso`) is taken.
 */
export function tripStart(dateRange: string | null | undefined, sentIso?: string): Date | null {
  const text = (dateRange ?? '').toLocaleLowerCase('az');
  const num = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (num) return utcDate(Number(num[3]), Number(num[2]) - 1, Number(num[1]));

  const word = text.match(/(\d{1,2})(?:\s*[–—-]\s*\d{1,2})?\s+([a-zəöüğışç]+)/);
  if (!word) return null;
  const mo = MONTH_WORDS.indexOf(word[2]);
  if (mo < 0) return null;
  const day = Number(word[1]);
  const year = text.match(/\b(20\d{2})\b/);
  if (year) {
    // "28 dekabr – 4 yanvar 2027": the year belongs to the end; a December start is the year before
    const y = Number(year[1]);
    const endMonth = [...text.matchAll(/\d{1,2}\s+([a-zəöüğışç]+)/g)].map(m => MONTH_WORDS.indexOf(m[1])).filter(m => m >= 0).pop() ?? mo;
    return utcDate(endMonth < mo ? y - 1 : y, mo, day);
  }
  const sentDay = bakuDay(sentIso ?? new Date());
  const sentYear = new Date(sentDay).getUTCFullYear();
  for (const y of [sentYear, sentYear + 1]) {
    const d = utcDate(y, mo, day);
    if (d && d.getTime() >= sentDay) return d;
  }
  return null;
}

/** How long before departure the offer was sent. */
export const LEAD_BANDS = [
  { key: 'l1', label: '2 həftədən az', min: 0,   max: 14 },
  { key: 'l2', label: '2–4 həftə',     min: 14,  max: 30 },
  { key: 'l3', label: '1–2 ay',        min: 30,  max: 60 },
  { key: 'l4', label: '2–4 ay',        min: 60,  max: 120 },
  { key: 'l5', label: '4 aydan çox',   min: 120, max: Infinity },
];

/** Days from sending the offer to the trip start; null if the trip date is unknown or before the offer. */
export function leadDays(o: AOffer): number | null {
  const start = tripStart(o.date_range, o.created_at);
  if (!start) return null;
  const days = Math.round((start.getTime() - bakuDay(o.created_at)) / 86_400_000);
  return days >= 0 ? days : null;
}

/** Offers grouped by how far ahead the trip was; every band is listed, in order. */
export function byLeadTime(rows: AOffer[]): GroupRow[] {
  const res = group(rows, o => {
    const d = leadDays(o);
    if (d == null) return null;
    const b = LEAD_BANDS.find(b => d >= b.min && d < b.max)!;
    return { key: b.key, label: b.label };
  });
  return LEAD_BANDS.map(b => res.find(r => r.key === b.key) ?? { key: b.key, label: b.label, sent: 0, viewed: 0, sold: 0, conversion: 0, avgPrice: null, priceHigh: 0 });
}

/** Median days between the offer and the trip, over offers with a known trip date. */
export function medianLeadDays(rows: AOffer[]): number | null {
  const ds = rows.map(leadDays).filter((d): d is number => d != null).sort((a, b) => a - b);
  const m = median(ds);
  return m == null ? null : Math.round(m);
}

const MONTHS_AZ = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];

export interface MonthRow { key: string; label: string; sent: number; sold: number }

/** Demand by departure month (trip start), in calendar order. */
export function byDepartureMonth(rows: AOffer[]): MonthRow[] {
  const m = new Map<string, MonthRow>();
  for (const o of rows) {
    const d = tripStart(o.date_range, o.created_at);
    if (!d) continue;
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const r = m.get(key) ?? { key, label: `${MONTHS_AZ[d.getUTCMonth()]} ${d.getUTCFullYear()}`, sent: 0, sold: 0 };
    r.sent++; if (isSold(o)) r.sold++;
    m.set(key, r);
  }
  return [...m.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// ─── Sales value and clients ───────────────────────────────────────────────────

/** Adults in "2 böyük, 1 uşaq"; 1 if not written (the customer page counts the same way). */
export function adultsOf(passengers: string | null | undefined): number {
  const m = (passengers ?? '').match(/(\d+)\s*böyük/);
  const n = m ? parseInt(m[1], 10) : 1;
  return n > 0 ? n : 1;
}

/**
 * What a deal is worth: the chosen hotel for a sale, else the cheapest hotel.
 * Per-person prices are multiplied by the adults, as on the customer page.
 */
export function offerValue(o: AOffer): { value: number; currency: string } | null {
  const hs = (o.hotels ?? []).filter(h => typeof h.price === 'number' && h.price > 0);
  if (!hs.length) return null;
  const total = (h: typeof hs[number]) => (h.priceType === 'total' ? h.price! : h.price! * adultsOf(o.passengers));
  const chosen = isSold(o) && o.selected_hotel ? hs.find(h => h.name === o.selected_hotel) : undefined;
  const h = chosen ?? hs.reduce((a, b) => (total(b) < total(a) ? b : a));
  return { value: Math.round(total(h)), currency: h.currency ?? 'AZN' };
}

export interface ValueRow {
  currency: string;
  soldCount: number; soldTotal: number; avgDeal: number | null; maxDeal: number | null;
  openCount: number; openTotal: number;        // still valid, no answer against
  priceHighCount: number; priceHighTotal: number;
  lostCount: number; lostTotal: number;        // "maraqlanmır" or expired without a sale
  expiringCount: number; expiringTotal: number; // open offers that expire within 3 days
  notInterestedCount: number; expiredCount: number;
}

/** Sales, open and lost value per currency (AZN first). Every offer lands in exactly one bucket. */
export function salesValue(rows: AOffer[], now = Date.now()): ValueRow[] {
  const m = new Map<string, ValueRow>();
  for (const o of rows) {
    const v = offerValue(o);
    if (!v) continue;
    const r = m.get(v.currency) ?? { currency: v.currency, soldCount: 0, soldTotal: 0, avgDeal: null, maxDeal: null, openCount: 0, openTotal: 0, priceHighCount: 0, priceHighTotal: 0, lostCount: 0, lostTotal: 0, expiringCount: 0, expiringTotal: 0, notInterestedCount: 0, expiredCount: 0 };
    const expired = !!o.expires_at && new Date(o.expires_at).getTime() < now;
    if (isSold(o)) {
      r.soldCount++; r.soldTotal += v.value; r.maxDeal = Math.max(r.maxDeal ?? 0, v.value);
    } else if (o.customer_response === 'not_interested' || expired) {
      r.lostCount++; r.lostTotal += v.value;
      if (o.customer_response === 'not_interested') r.notInterestedCount++; else r.expiredCount++;
    } else if (o.customer_response === 'price_high') {
      r.priceHighCount++; r.priceHighTotal += v.value;
    } else {
      r.openCount++; r.openTotal += v.value;
      if (o.expires_at && new Date(o.expires_at).getTime() - now < 3 * 86_400_000) { r.expiringCount++; r.expiringTotal += v.value; }
    }
    m.set(v.currency, r);
  }
  return [...m.values()]
    .map(r => ({ ...r, avgDeal: r.soldCount ? Math.round(r.soldTotal / r.soldCount) : null }))
    .sort((a, b) => (a.currency === 'AZN' ? -1 : b.currency === 'AZN' ? 1 : b.soldTotal - a.soldTotal));
}

export interface HistoryOffer { client_id: string | null; status: string | null; created_at: string }

export interface ClientStats {
  clients: number;
  newClients: number; newSold: number;             // first offer ever in this period
  returning: number; returningSold: number;        // had an offer before this period
  repeatBuyers: number;                            // bought 2+ times, all time
  soldOffers: number;                              // sales in this period
  repeatSales: number;                             // of them, by clients who bought 2+ times
  soldValue: Record<string, number>;               // sales volume per currency
  repeatValue: Record<string, number>;             // of it, from clients who bought 2+ times
  top: { key: string; name: string; deals: number; totals: { currency: string; value: number }[]; lastSale: string; destination: string }[];
}

/**
 * Who the clients of a period are. `history` is every offer of these clients
 * (any date), used to tell new from returning ones; `periodStart` null = all time,
 * where nobody can be "returning" and only repeat buyers are counted.
 */
export function clientStats(rows: AOffer[], history: HistoryOffer[], periodStart: number | null, topN = 5): ClientStats {
  const keyOf = (o: AOffer) => o.client_id ?? (o.client_name ? `name:${o.client_name.trim().toLowerCase()}` : null);
  const per = new Map<string, { name: string; sold: number; deals: number; totals: Map<string, number>; lastSale: string; destination: string }>();
  for (const o of rows) {
    const k = keyOf(o);
    if (!k) continue;
    const c = per.get(k) ?? { name: o.client_name?.trim() || 'Adsız müştəri', sold: 0, deals: 0, totals: new Map(), lastSale: '', destination: '' };
    if (isSold(o)) {
      c.sold++; c.deals++;
      if (o.created_at > c.lastSale) { c.lastSale = o.created_at; c.destination = (o.destination || '').split(',')[0].trim(); }
      const v = offerValue(o);
      if (v) c.totals.set(v.currency, (c.totals.get(v.currency) ?? 0) + v.value);
    }
    per.set(k, c);
  }

  const earlier = new Set<string>();
  const soldEver = new Map<string, number>();
  for (const h of history) {
    if (!h.client_id) continue;
    if (periodStart != null && new Date(h.created_at).getTime() < periodStart) earlier.add(h.client_id);
    if (h.status === 'selected') soldEver.set(h.client_id, (soldEver.get(h.client_id) ?? 0) + 1);
  }

  let newClients = 0, newSold = 0, returning = 0, returningSold = 0, repeatBuyers = 0, soldOffers = 0, repeatSales = 0;
  const soldValue: Record<string, number> = {}, repeatValue: Record<string, number> = {};
  for (const [k, c] of per) {
    const isReturning = periodStart != null && earlier.has(k);
    if (isReturning) { returning++; if (c.sold) returningSold++; }
    else { newClients++; if (c.sold) newSold++; }
    const bought = k.startsWith('name:') ? c.sold : Math.max(soldEver.get(k) ?? 0, c.sold);
    soldOffers += c.sold;
    for (const [cur, v] of c.totals) soldValue[cur] = (soldValue[cur] ?? 0) + v;
    if (bought >= 2) {
      repeatBuyers++; repeatSales += c.sold;
      for (const [cur, v] of c.totals) repeatValue[cur] = (repeatValue[cur] ?? 0) + v;
    }
  }

  const top = [...per.entries()]
    .filter(([, c]) => c.deals > 0)
    .map(([key, c]) => ({ key, name: c.name, deals: c.deals, lastSale: c.lastSale, destination: c.destination, totals: [...c.totals].map(([currency, value]) => ({ currency, value })).sort((a, b) => (a.currency === 'AZN' ? -1 : b.currency === 'AZN' ? 1 : b.value - a.value)) }))
    .sort((a, b) => b.deals - a.deals || (b.totals[0]?.value ?? 0) - (a.totals[0]?.value ?? 0))
    .slice(0, topN);

  return { clients: per.size, newClients, newSold, returning, returningSold, repeatBuyers, soldOffers, repeatSales, soldValue, repeatValue, top };
}

/**
 * Why sales volume changed between two periods. Volume = offers × conversion × average deal,
 * so the factor whose change is largest (in the direction of the volume change) is named.
 */
export function salesDriver(
  cur: { sent: number; sold: number; total: number },
  prev: { sent: number; sold: number; total: number },
): { key: 'sent' | 'conversion' | 'avg'; label: string; from: number; to: number } | null {
  if (!prev.sent || !prev.sold || !cur.sent || !cur.sold || cur.total === prev.total) return null;
  const f = [
    { key: 'sent' as const,       label: 'Təklif sayı', from: prev.sent,                                   to: cur.sent },
    { key: 'conversion' as const, label: 'Satış faizi', from: Math.round((prev.sold / prev.sent) * 100),  to: Math.round((cur.sold / cur.sent) * 100) },
    { key: 'avg' as const,        label: 'Orta satış',  from: Math.round(prev.total / prev.sold),          to: Math.round(cur.total / cur.sold) },
  ];
  const up = cur.total > prev.total;
  const ratio = (x: typeof f[number]) => Math.log(Math.max(x.to, 0.5) / Math.max(x.from, 0.5));
  const same = f.filter(x => (up ? ratio(x) > 0 : ratio(x) < 0));
  if (!same.length) return null;
  return same.reduce((a, b) => (Math.abs(ratio(b)) > Math.abs(ratio(a)) ? b : a));
}
