/**
 * Analytics must give correct numbers for ANY agency — small, large, empty,
 * mixed currencies, missing data. Run with:  npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type AOffer, kpis, losses, byDestination, bySource, byPriceBand, topHotels,
  viewTiming, repeatClients, insights, delta, offerPriceAzn,
} from '../lib/analytics';

let seq = 0;
function offer(p: Partial<AOffer> = {}): AOffer {
  seq++;
  return {
    id: `o${seq}`, agency_id: 'a1', client_id: null, client_name: `Client ${seq}`,
    destination: 'Antalya, Türkiyə', views_count: 0, status: 'pending', customer_response: null,
    created_at: '2026-11-01T08:00:00Z', last_viewed_at: null, expires_at: null,
    selected_hotel: null, parent_offer_id: null,
    hotels: [{ name: 'Hotel A', price: 1500, currency: 'AZN' }, { name: 'Hotel B', price: 1200, currency: 'AZN' }],
    ...p,
  };
}
const sold = (p: Partial<AOffer> = {}) =>
  offer({ status: 'selected', views_count: 3, customer_response: 'interested', selected_hotel: 'Hotel A', last_viewed_at: '2026-11-01T10:00:00Z', ...p });

// ── KPIs ──────────────────────────────────────────────────────────────────────
test('empty agency: all zeros, no division by zero', () => {
  const k = kpis([]);
  assert.deepEqual(k, { sent: 0, viewed: 0, viewedPct: 0, responded: 0, respondedPct: 0, sold: 0, conversion: 0, avgDeal: null, medianHoursToView: null });
});

test('conversion = sold ÷ sent (not ÷ views)', () => {
  const rows = [sold(), sold({ views_count: 10 }), offer({ views_count: 5 }), offer()];
  const k = kpis(rows);
  assert.equal(k.sent, 4);
  assert.equal(k.sold, 2);
  assert.equal(k.conversion, 50);
  assert.equal(k.viewed, 3);
  assert.equal(k.viewedPct, 75);
});

test('a sold offer counts as responded even without a stored response', () => {
  const k = kpis([sold({ customer_response: null }), offer()]);
  assert.equal(k.responded, 1);
  assert.equal(k.respondedPct, 50);
});

test('average deal uses the chosen hotel price, AZN only', () => {
  const rows = [
    sold({ selected_hotel: 'Hotel A' }),                                   // 1500
    sold({ selected_hotel: 'Hotel B' }),                                   // 1200
    sold({ selected_hotel: 'Euro', hotels: [{ name: 'Euro', price: 999, currency: 'EUR' }] }), // ignored
  ];
  assert.equal(kpis(rows).avgDeal, 1350);
});

test('median hours to view ignores unviewed offers and negative clocks', () => {
  const rows = [
    offer({ views_count: 1, created_at: '2026-11-01T08:00:00Z', last_viewed_at: '2026-11-01T09:00:00Z' }), // 1h
    offer({ views_count: 1, created_at: '2026-11-01T08:00:00Z', last_viewed_at: '2026-11-01T11:00:00Z' }), // 3h
    offer({ views_count: 1, created_at: '2026-11-01T08:00:00Z', last_viewed_at: '2026-11-01T13:00:00Z' }), // 5h
    offer({ views_count: 0, last_viewed_at: null }),
    offer({ views_count: 1, created_at: '2026-11-01T08:00:00Z', last_viewed_at: '2026-11-01T07:00:00Z' }), // clock skew → dropped
  ];
  assert.equal(kpis(rows).medianHoursToView, 3);
});

// ── Price ─────────────────────────────────────────────────────────────────────
test('offer price: chosen hotel, else cheapest AZN, null when no AZN price', () => {
  assert.equal(offerPriceAzn(offer()), 1200);
  assert.equal(offerPriceAzn(offer({ status: 'selected', selected_hotel: 'Hotel A' })), 1500);
  assert.equal(offerPriceAzn(offer({ hotels: [{ name: 'X', price: 500, currency: 'USD' }] })), null);
  assert.equal(offerPriceAzn(offer({ hotels: [] })), null);
  assert.equal(offerPriceAzn(offer({ hotels: null })), null);
  assert.equal(offerPriceAzn(offer({ hotels: [{ name: 'Free', price: 0 }] })), null);
  // missing currency is treated as AZN (older offers)
  assert.equal(offerPriceAzn(offer({ hotels: [{ name: 'Old', price: 700 }] })), 700);
});

// ── Losses ────────────────────────────────────────────────────────────────────
test('each unsold offer has exactly one loss reason', () => {
  const rows = [
    sold(),
    offer({ views_count: 0 }),                                      // never
    offer({ views_count: 2 }),                                      // silent
    offer({ views_count: 2, customer_response: 'price_high' }),     // price
    offer({ views_count: 1, customer_response: 'not_interested' }), // no
    offer({ views_count: 0, customer_response: 'price_high' }),     // price wins over never
    offer({ views_count: 2, customer_response: 'interested' }),     // warm: said yes, no hotel yet
  ];
  const l = Object.fromEntries(losses(rows).map(x => [x.key, x.count]));
  assert.deepEqual(l, { never: 1, silent: 1, warm: 1, price: 2, no: 1 });
  const total = losses(rows).reduce((s, x) => s + x.count, 0);
  assert.equal(total, rows.length - kpis(rows).sold);
});

// ── Groups ────────────────────────────────────────────────────────────────────
test('destinations group by city and ignore the country part and case', () => {
  const rows = [
    offer({ destination: 'Antalya, Türkiyə' }), sold({ destination: 'antalya' }),
    offer({ destination: 'Dubay, BƏƏ' }), offer({ destination: '' }),
  ];
  const d = byDestination(rows);
  const antalya = d.find(x => x.key === 'antalya')!;
  assert.equal(antalya.sent, 2);
  assert.equal(antalya.sold, 1);
  assert.equal(antalya.conversion, 50);
  assert.ok(d.find(x => x.label === 'Digər'), 'empty destination falls into Digər');
  assert.equal(d.reduce((s, x) => s + x.sent, 0), rows.length, 'no offer lost or double counted');
});

test('sources: unknown clients are counted, labels are Azerbaijani', () => {
  const src: Record<string, string> = { c1: 'instagram', c2: 'referral' };
  const rows = [
    offer({ client_id: 'c1' }), sold({ client_id: 'c1' }),
    sold({ client_id: 'c2' }), offer({ client_id: null }), offer({ client_id: 'missing' }),
  ];
  const s = bySource(rows, id => (id ? src[id] ?? 'unknown' : 'unknown'));
  const by = Object.fromEntries(s.map(x => [x.key, x]));
  assert.equal(by.instagram.conversion, 50);
  assert.equal(by.referral.conversion, 100);
  assert.equal(by.unknown.sent, 2);
  assert.equal(by.unknown.label, 'Bilinmir');
  assert.equal(by.referral.label, 'Tövsiyə');
});

test('price bands: boundaries go to the upper band, all four always present', () => {
  const at = (price: number) => offer({ hotels: [{ name: 'H', price, currency: 'AZN' }] });
  const rows = [at(999), at(1000), at(1999.99), at(2000), at(3000), at(9000), offer({ hotels: [] })];
  const b = Object.fromEntries(byPriceBand(rows).map(x => [x.key, x.sent]));
  assert.deepEqual(b, { b1: 1, b2: 2, b3: 1, b4: 2 });
  assert.equal(byPriceBand([]).length, 4);
});

test('top hotels: selection rate per hotel, only sold offers count as chosen', () => {
  const rows = [
    sold({ selected_hotel: 'Hotel A' }), sold({ selected_hotel: 'Hotel A' }),
    offer(), offer({ status: 'pending', selected_hotel: 'Hotel B' }), // not sold → not chosen
  ];
  const h = Object.fromEntries(topHotels(rows).map(x => [x.name, x]));
  assert.equal(h['Hotel A'].offered, 4);
  assert.equal(h['Hotel A'].chosen, 2);
  assert.equal(h['Hotel A'].rate, 50);
  assert.equal(h['Hotel B'].chosen, 0);
  assert.equal(topHotels(rows)[0].name, 'Hotel A', 'most chosen first');
});

// ── Time ──────────────────────────────────────────────────────────────────────
test('view timing uses Baku time (UTC+4) and Monday-first weekdays', () => {
  const rows = [
    offer({ views_count: 1, last_viewed_at: '2026-11-30T21:30:00Z' }), // Mon 01:30 Baku → night, Monday
    offer({ views_count: 1, last_viewed_at: '2026-11-30T03:00:00Z' }), // Mon 07:00 → morning
    offer({ views_count: 1, last_viewed_at: '2026-11-30T10:00:00Z' }), // Mon 14:00 → day
    offer({ views_count: 1, last_viewed_at: '2026-11-30T16:00:00Z' }), // Mon 20:00 → evening
    offer({ views_count: 0, last_viewed_at: '2026-11-30T16:00:00Z' }), // not viewed → ignored
  ];
  const t = viewTiming(rows);
  assert.deepEqual(t.parts.map(p => p.count), [1, 1, 1, 1]);
  assert.equal(t.days[0].count, 3, 'three views on Monday (Baku)');
  assert.equal(t.days[1].count, 1, 'Mon 21:30 UTC is Tuesday 01:30 in Baku');
});

// ── Repeat clients ────────────────────────────────────────────────────────────
test('repeat clients by client id, falling back to name', () => {
  const rows = [
    offer({ client_id: 'c1' }), sold({ client_id: 'c1' }),
    offer({ client_id: null, client_name: 'Aysel' }), offer({ client_id: null, client_name: 'aysel' }),
    offer({ client_id: 'c3' }),
  ];
  assert.deepEqual(repeatClients(rows), { clients: 3, repeat: 2, repeatSold: 1 });
});

// ── Insights & delta ──────────────────────────────────────────────────────────
test('no insights from tiny samples', () => {
  const rows = [sold({ client_id: 'c1' }), offer({ client_id: 'c2' })];
  const tips = insights({
    sources: bySource(rows, () => 'instagram'), dests: byDestination(rows), bands: byPriceBand(rows),
    timing: viewTiming(rows), losses: losses(rows), k: kpis(rows),
  });
  assert.equal(tips.length, 0);
});

function scenario(perGroup: number, soldRef: number, soldInsta: number) {
  const src: Record<string, string> = {};
  const rows: AOffer[] = [];
  for (let i = 0; i < perGroup; i++) {
    src[`r${i}`] = 'referral';
    rows.push(i < soldRef ? sold({ client_id: `r${i}`, destination: 'Tbilisi' }) : offer({ client_id: `r${i}`, views_count: 1, destination: 'Tbilisi' }));
    src[`i${i}`] = 'instagram';
    rows.push(i < soldInsta ? sold({ client_id: `i${i}`, destination: 'Dubay' }) : offer({ client_id: `i${i}`, views_count: 2, destination: 'Dubay', last_viewed_at: '2026-11-30T16:00:00Z' }));
  }
  return insights({
    sources: bySource(rows, id => (id ? src[id] : 'unknown')), dests: byDestination(rows), bands: byPriceBand(rows),
    timing: viewTiming(rows), losses: losses(rows), k: kpis(rows),
  });
}

test('insights: 4 vs 4 offers is only an early sign, never a firm claim', () => {
  const tips = scenario(4, 4, 0);
  assert.match(tips[0], /təklifə baxılıb, cavab verilməyib/, 'the call list comes first');
  assert.ok(!tips.some(t => /etibarlıdır/.test(t) && /Tövsiyə/.test(t)), 'no "reliable" claim from 8 offers');
  assert.ok(tips.some(t => t === 'Tövsiyə: 4 təklif, 4 satış (100%). Digər kanallarda: 4 təklif, 0 satış (0%). Fərq hələ etibarlı deyil.'), tips.join(' | '));
  assert.ok(tips.length <= 5);
});

test('insights: a large, clear gap is stated as reliable', () => {
  const tips = scenario(40, 24, 6); // 60% vs 15%
  assert.ok(tips.some(t => t === 'Ən çox satan kanal — Tövsiyə: 40 təklif, 24 satış (60%). Digər kanallarda: 40 təklif, 6 satış (15%). Fərq etibarlıdır.'), tips.join(' | '));
  assert.ok(tips.some(t => /^İstiqamətlər: ən çox satan Tbilisi \(40 təklif, 24 satış, 60%\).*Fərq etibarlıdır\./.test(t)), tips.join(' | '));
});

test('insights: similar channels with plenty of data → "no reliable difference"', () => {
  const tips = scenario(25, 8, 7); // 32% vs 28%
  assert.ok(tips.some(t => /^Kanalların satış faizi bir-birinə yaxındır/.test(t)), tips.join(' | '));
  assert.ok(!tips.some(t => /Ən çox satan kanal/.test(t)));
});

test('timing: an even spread produces no "best time" claim', () => {
  const rows = ['T21:00:00Z', 'T03:00:00Z', 'T10:00:00Z', 'T16:00:00Z'].flatMap(h =>
    [1, 2, 3].map(d => offer({ views_count: 1, last_viewed_at: `2026-11-0${d}${h}` })));
  const tips = insights({ sources: [], dests: [], bands: byPriceBand([]), timing: viewTiming(rows), losses: losses([]), k: kpis(rows) });
  assert.equal(tips.length, 0);
});

test('delta handles growth, drops and an empty previous period', () => {
  assert.equal(delta(15, 10), 50);
  assert.equal(delta(5, 10), -50);
  assert.equal(delta(0, 0), 0);
  assert.equal(delta(7, 0), null, 'no % change from zero');
});

test('large agency: 5000 offers compute quickly and add up', () => {
  const rows: AOffer[] = Array.from({ length: 5000 }, (_, i) =>
    i % 4 === 0 ? sold({ destination: ['Antalya', 'Dubay', 'Baku'][i % 3] }) : offer({ views_count: i % 3, destination: ['Antalya', 'Dubay', 'Baku'][i % 3] }));
  const t0 = Date.now();
  const k = kpis(rows);
  const d = byDestination(rows);
  assert.equal(k.sold, 1250);
  assert.equal(k.conversion, 25);
  assert.equal(d.reduce((s, x) => s + x.sent, 0), 5000);
  assert.ok(Date.now() - t0 < 500, 'under half a second');
});

import { tripStart, leadDays, byLeadTime, medianLeadDays, byDepartureMonth } from '../lib/analytics';

const tripOffer = (created: string, range: string, sold = false): AOffer => ({
  id: Math.random().toString(36), agency_id: 'a', client_id: null, client_name: null, destination: 'Antalya',
  views_count: 1, status: sold ? 'selected' : null, customer_response: null, created_at: created,
  last_viewed_at: null, expires_at: null, selected_hotel: null, parent_offer_id: null, hotels: [], date_range: range,
});

test('tripStart reads the first date and rejects bad ones', () => {
  assert.equal(tripStart('12.06.2027 – 19.06.2027 (7 gecə)')?.toISOString().slice(0, 10), '2027-06-12');
  assert.equal(tripStart(''), null);
  assert.equal(tripStart(null), null);
  assert.equal(tripStart('31.02.2027 – 05.03.2027'), null);
});

test('leadDays counts calendar days from sending to departure', () => {
  assert.equal(leadDays(tripOffer('2027-06-01T22:00:00Z', '12.06.2027 – 19.06.2027')), 10); // 02:00 on 2 June in Baku
  assert.equal(leadDays(tripOffer('2027-06-20T10:00:00Z', '12.06.2027 – 19.06.2027')), null); // trip already started
  assert.equal(leadDays(tripOffer('2027-06-01T10:00:00Z', '')), null);
});

test('byLeadTime lists every band in order and counts sales', () => {
  const rows = [
    tripOffer('2027-06-01T10:00:00Z', '05.06.2027 – 10.06.2027', true),   // 4 days
    tripOffer('2027-01-01T10:00:00Z', '01.03.2027 – 08.03.2027'),          // 59 days
    tripOffer('2027-01-01T10:00:00Z', '01.09.2027 – 08.09.2027', true),    // 243 days
    tripOffer('2027-01-01T10:00:00Z', ''),                                 // unknown: left out
  ];
  const b = byLeadTime(rows);
  assert.deepEqual(b.map(r => r.key), ['l1', 'l2', 'l3', 'l4', 'l5']);
  assert.deepEqual(b.map(r => r.sent), [1, 0, 1, 0, 1]);
  assert.deepEqual(b.map(r => r.sold), [1, 0, 0, 0, 1]);
  assert.equal(b[0].conversion, 100);
  assert.equal(medianLeadDays(rows), 59);
  assert.equal(medianLeadDays([]), null);
});

test('byDepartureMonth groups by trip start month in calendar order', () => {
  const rows = [
    tripOffer('2027-01-01T10:00:00Z', '10.07.2027 – 17.07.2027', true),
    tripOffer('2027-01-01T10:00:00Z', '02.06.2027 – 09.06.2027'),
    tripOffer('2027-01-01T10:00:00Z', '28.07.2027 – 04.08.2027'),
  ];
  const m = byDepartureMonth(rows);
  assert.deepEqual(m.map(r => r.label), ['İyun 2027', 'İyul 2027']);
  assert.deepEqual(m.map(r => [r.sent, r.sold]), [[1, 0], [2, 1]]);
});

test('tripStart reads hand-typed Azerbaijani dates', () => {
  const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
  assert.equal(iso(tripStart('14–21 iyun', '2026-11-20T10:00:00Z')), '2027-06-14');
  assert.equal(iso(tripStart('20–23 dekabr', '2026-11-20T10:00:00Z')), '2026-12-20');
  assert.equal(iso(tripStart('20–23 Dekabr', '2026-12-21T10:00:00Z')), '2027-12-20');
  assert.equal(iso(tripStart('28 dekabr – 4 yanvar 2027')), '2026-12-28');
  assert.equal(iso(tripStart('5–12 avqust 2027')), '2027-08-05');
  assert.equal(tripStart('iyunda bir həftə'), null);
  assert.equal(tripStart('5–12 xyz'), null);
  assert.equal(leadDays(tripOffer('2026-11-20T10:00:00Z', '14–21 iyun')), 206);
});

import { adultsOf, offerValue, salesValue, clientStats } from '../lib/analytics';

const valOffer = (o: Partial<AOffer>): AOffer => ({
  id: Math.random().toString(36), agency_id: 'a', client_id: null, client_name: null, destination: 'Antalya',
  views_count: 1, status: null, customer_response: null, created_at: '2027-01-10T10:00:00Z',
  last_viewed_at: null, expires_at: null, selected_hotel: null, parent_offer_id: null, hotels: [], ...o,
});

test('offerValue counts per-person prices for every adult and uses the chosen hotel', () => {
  assert.equal(adultsOf('2 böyük, 1 uşaq (3–12)'), 2);
  assert.equal(adultsOf(''), 1);
  const hotels = [
    { name: 'A', price: 1000, currency: 'AZN', priceType: 'per_person' as const },
    { name: 'B', price: 1500, currency: 'AZN', priceType: 'total' as const },
  ];
  // not sold: the cheapest deal — A is 2 × 1000 = 2000, B is 1500 in total
  assert.deepEqual(offerValue(valOffer({ hotels, passengers: '2 böyük' })), { value: 1500, currency: 'AZN' });
  assert.deepEqual(offerValue(valOffer({ hotels, passengers: '2 böyük', status: 'selected', selected_hotel: 'A' })), { value: 2000, currency: 'AZN' });
  assert.equal(offerValue(valOffer({ hotels: [] })), null);
});

test('salesValue puts each offer in one bucket per currency', () => {
  const NOW = Date.UTC(2027, 0, 20);
  const h = (price: number, currency = 'AZN') => [{ name: 'H', price, currency, priceType: 'total' as const }];
  const rows = [
    valOffer({ hotels: h(3000), status: 'selected', selected_hotel: 'H' }),
    valOffer({ hotels: h(1000), status: 'selected', selected_hotel: 'H' }),
    valOffer({ hotels: h(500), customer_response: 'price_high' }),
    valOffer({ hotels: h(700), customer_response: 'not_interested' }),
    valOffer({ hotels: h(900), expires_at: '2027-01-15T00:00:00Z' }),          // expired → lost
    valOffer({ hotels: h(400), expires_at: '2027-02-01T00:00:00Z' }),          // open
    valOffer({ hotels: h(200, 'USD'), status: 'selected', selected_hotel: 'H' }),
  ];
  const [azn, usd] = salesValue(rows, NOW);
  assert.equal(azn.currency, 'AZN');
  assert.deepEqual([azn.soldCount, azn.soldTotal, azn.avgDeal, azn.maxDeal], [2, 4000, 2000, 3000]);
  assert.deepEqual([azn.priceHighCount, azn.priceHighTotal], [1, 500]);
  assert.deepEqual([azn.lostCount, azn.lostTotal], [2, 1600]);
  assert.deepEqual([azn.openCount, azn.openTotal], [1, 400]);
  assert.deepEqual([usd.currency, usd.soldTotal], ['USD', 200]);
});

test('clientStats tells new, returning and repeat buyers apart', () => {
  const start = Date.UTC(2027, 0, 1);
  const h = [{ name: 'H', price: 1000, currency: 'AZN', priceType: 'total' as const }];
  const rows = [
    valOffer({ client_id: 'c1', client_name: 'Leyla', hotels: h, status: 'selected', selected_hotel: 'H' }),
    valOffer({ client_id: 'c1', client_name: 'Leyla', hotels: h }),
    valOffer({ client_id: 'c2', client_name: 'Kamran', hotels: h, status: 'selected', selected_hotel: 'H' }),
    valOffer({ client_id: 'c3', client_name: 'Aysel', hotels: h }),
  ];
  const history = [
    { client_id: 'c1', status: 'selected', created_at: '2026-06-01T10:00:00Z' },   // bought last year too
    { client_id: 'c1', status: 'selected', created_at: '2027-01-10T10:00:00Z' },
    { client_id: 'c2', status: 'selected', created_at: '2027-01-10T10:00:00Z' },
    { client_id: 'c3', status: null,       created_at: '2027-01-10T10:00:00Z' },
  ];
  const s = clientStats(rows, history, start);
  assert.deepEqual([s.clients, s.newClients, s.newSold, s.returning, s.returningSold, s.repeatBuyers], [3, 2, 1, 1, 1, 1]);
  assert.deepEqual(s.top.map(t => t.name), ['Leyla', 'Kamran']);
  assert.deepEqual(s.top[0].totals, [{ currency: 'AZN', value: 1000 }]);
  // all time: nobody is "returning"
  assert.equal(clientStats(rows, history, null).returning, 0);
});

import { salesDriver } from '../lib/analytics';

test('salesDriver names the factor that moved volume the most', () => {
  // fewer offers, same conversion and average → offers
  assert.equal(salesDriver({ sent: 40, sold: 10, total: 30000 }, { sent: 80, sold: 20, total: 60000 })?.key, 'sent');
  // same offers, lower conversion
  assert.equal(salesDriver({ sent: 50, sold: 5, total: 15000 }, { sent: 50, sold: 15, total: 45000 })?.key, 'conversion');
  // more volume through a bigger average deal
  const d = salesDriver({ sent: 50, sold: 10, total: 60000 }, { sent: 52, sold: 10, total: 30000 });
  assert.deepEqual([d?.key, d?.from, d?.to], ['avg', 3000, 6000]);
  // nothing to compare
  assert.equal(salesDriver({ sent: 5, sold: 1, total: 100 }, { sent: 0, sold: 0, total: 0 }), null);
});

test('clientStats keeps the last sale, its destination and the repeat share', () => {
  const h = [{ name: 'H', price: 1000, currency: 'AZN', priceType: 'total' as const }];
  const rows = [
    valOffer({ client_id: 'c1', client_name: 'Leyla', hotels: h, status: 'selected', selected_hotel: 'H', destination: 'Antalya, Türkiyə', created_at: '2027-01-05T10:00:00Z' }),
    valOffer({ client_id: 'c1', client_name: 'Leyla', hotels: h, status: 'selected', selected_hotel: 'H', destination: 'Dubay, BƏƏ', created_at: '2027-01-12T10:00:00Z' }),
    valOffer({ client_id: 'c2', client_name: 'Kamran', hotels: h, status: 'selected', selected_hotel: 'H' }),
  ];
  const s = clientStats(rows, [], Date.UTC(2027, 0, 1));
  assert.equal(s.top[0].destination, 'Dubay');
  assert.equal(s.top[0].lastSale, '2027-01-12T10:00:00Z');
  assert.deepEqual([s.soldOffers, s.repeatSales, s.repeatBuyers], [3, 2, 1]);
  assert.deepEqual([s.soldValue.AZN, s.repeatValue.AZN], [3000, 2000]);
});

test('per-person price: group prices are divided by the adults, other currencies are left out', () => {
  const total = [{ name: 'H', price: 3000, currency: 'AZN', priceType: 'total' as const }];
  const pp    = [{ name: 'H', price: 1500, currency: 'AZN', priceType: 'per_person' as const }];
  const sold  = { status: 'selected', selected_hotel: 'H', passengers: '2 böyük, 1 uşaq (2–12)' };
  assert.equal(offerPriceAzn(valOffer({ ...sold, hotels: total })), 1500);
  assert.equal(kpis([valOffer({ ...sold, hotels: total }), valOffer({ ...sold, hotels: pp })]).avgDeal, 1500);
  // chosen in USD: the AZN alternative is not its price
  assert.equal(offerPriceAzn(valOffer({ ...sold, hotels: [{ name: 'H', price: 1000, currency: 'USD' }, { name: 'B', price: 900, currency: 'AZN' }] })), null);
});

test('median time to view averages the two middle values', () => {
  const at = (h: number) => valOffer({ views_count: 1, created_at: '2026-12-10T08:00:00Z', last_viewed_at: new Date(Date.UTC(2026, 11, 10, 8 + h)).toISOString() });
  assert.equal(kpis([at(1), at(9)]).medianHoursToView, 5);
  assert.equal(kpis([at(1), at(2), at(9)]).medianHoursToView, 2);
});

test('days before the trip are counted from the Baku day', () => {
  // 01:00 on 15 December in Baku is still 14 December in UTC
  assert.equal(leadDays(valOffer({ created_at: '2026-12-14T21:00:00Z', date_range: '20.12.2026 – 27.12.2026 (7 gecə)' })), 5);
  assert.equal(leadDays(valOffer({ created_at: '2026-12-14T21:00:00Z', date_range: '15 dekabr' })), 0);
});

test('fetchAll reads past the 1,000-row page and stops on an error', async () => {
  const { fetchAll, chunks } = await import('../lib/fetch-all');
  const rows = Array.from({ length: 2500 }, (_, i) => i);
  const page = async (from: number, to: number) => ({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null });
  assert.deepEqual(await fetchAll<number>(page), rows);
  assert.equal((await fetchAll<number>(page, 1500)).length, 1500);
  assert.deepEqual(await fetchAll<number>(async () => ({ data: [], error: null })), []);
  await assert.rejects(fetchAll(async () => ({ data: null, error: { message: 'x' } })));
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test('group total: adults and priced children; offers without a child price stay as they were', async () => {
  const { groupTotal, childrenOf } = await import('../lib/price');
  assert.equal(childrenOf('2 böyük, 1 uşaq (2–12)'), 1);
  assert.equal(childrenOf('2 böyük'), 0);
  assert.equal(groupTotal({ price: 1000, priceType: 'per_person', childPrice: 600 }, 2, 2), 3200);
  assert.equal(groupTotal({ price: 1000, childPrice: 0 }, 2, 1), 2000);              // free child
  assert.equal(groupTotal({ price: 1000 }, 2, 1), 2000);                              // older offer
  assert.equal(groupTotal({ price: 3000, priceType: 'total', childPrice: 600 }, 2, 1), 3000);
  assert.equal(groupTotal({ price: 1000, childPrice: 600 }, 2, 0), 2000);             // no children
  assert.equal(groupTotal({ price: 0.1, childPrice: 0.2 }, 1, 1), 0.3);
  const o = valOffer({ status: 'selected', selected_hotel: 'H', passengers: '2 böyük, 1 uşaq (2–12)', hotels: [{ name: 'H', price: 1000, currency: 'AZN', priceType: 'per_person', childPrice: 600 }] });
  assert.equal(offerValue(o)?.value, 2600);
  assert.equal(offerPriceAzn(o), 1000); // the per-adult price does not change
});
