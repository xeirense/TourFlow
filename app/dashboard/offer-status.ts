// Shared by the server page and the client list (a 'use client' module can't export plain values to the server)
export type OfferStatusKey = '' | 'contact' | 'waiting' | 'viewed' | 'responded' | 'selected' | 'open' | 'price_high';

export const OFFER_STATUS: { key: OfferStatusKey; label: string }[] = [
  { key: '',          label: 'Hamısı' },
  { key: 'contact',   label: 'Əlaqə gözləyir' },
  { key: 'waiting',   label: 'Açılmayıb' },
  { key: 'viewed',    label: 'Baxılıb' },
  { key: 'responded', label: 'Cavab verib' },
  { key: 'selected',  label: 'Otel seçib' },
];

/**
 * Filters opened from analytics links, not shown as chips. Same rules as the
 * analytics value buckets: not sold, still valid, and no "not interested" answer.
 */
export const EXTRA_FILTERS: { key: OfferStatusKey; label: string }[] = [
  { key: 'open',       label: 'Açıq təkliflər' },
  { key: 'price_high', label: '“Qiymət yüksəkdir” deyənlər' },
];

export function parseOfferStatus(raw: string | undefined): OfferStatusKey {
  return [...OFFER_STATUS, ...EXTRA_FILTERS].find(s => s.key && s.key === raw)?.key ?? '';
}

// How far back the offers list goes. Shared by the server query and the list's select.
export type OfferPeriodKey = '7' | '30' | '90' | '365' | 'all';
export const OFFER_PERIODS: { key: OfferPeriodKey; label: string; days: number | null }[] = [
  { key: '7',   label: 'Son 1 həftə', days: 7 },
  { key: '30',  label: 'Son 1 ay',    days: 30 },
  { key: '90',  label: 'Son 3 ay',    days: 90 },
  { key: '365', label: 'Son 1 il',    days: 365 },
  { key: 'all', label: 'Hamısı',      days: null },
];
export const DEFAULT_OFFER_PERIOD: OfferPeriodKey = '30';
/** Most offers one list loads; the newest ones come first. */
export const OFFER_LIST_LIMIT = 500;

export function parseOfferPeriod(raw: string | undefined): OfferPeriodKey {
  return OFFER_PERIODS.find(p => p.key === raw)?.key ?? DEFAULT_OFFER_PERIOD;
}

const AZ_MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];

/** Day heading for an offer in Baku time (UTC+4): Bu gün, Dünən, Son 7 gün, then the month. */
export function dayGroup(iso: string, now = Date.now()): string {
  const BAKU = 4 * 3_600_000;
  const day = (t: number) => Math.floor((t + BAKU) / 86_400_000);
  const diff = day(now) - day(new Date(iso).getTime());
  if (diff <= 0) return 'Bu gün';
  if (diff === 1) return 'Dünən';
  if (diff < 7) return 'Son 7 gün';
  const d = new Date(new Date(iso).getTime() + BAKU);
  const nowY = new Date(now + BAKU).getUTCFullYear();
  return `${AZ_MONTHS[d.getUTCMonth()]}${d.getUTCFullYear() !== nowY ? ` ${d.getUTCFullYear()}` : ''}`;
}
