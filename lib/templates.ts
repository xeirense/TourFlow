// Offer templates: a saved offer without the customer. Everything that repeats
// between customers is kept (trip basics, travellers, validity, hotel
// variants); customer name, phone and dates are filled in each time.

export const INCLUDE_LABELS: Record<string, string> = {
  flight: 'Aviabilet', hotel: 'Otel', meal: 'Qidalanma', transfer: 'Transfer', insurance: 'Sığorta',
};

export const TEMPLATE_COLUMNS = 'id, name, destination, nights, adults, children, expiry_days, includes, hotels, note, created_by, created_at';

/** Names compare without case or extra spaces: "Antalya 7 gecə" = " antalya  7 GECƏ". */
export function sameTemplateName(a: string, b: string): boolean {
  const n = (x: string) => x.trim().replace(/\s+/g, ' ').toLocaleLowerCase('az');
  return n(a) === n(b);
}

const INCLUDE_KEYS = Object.keys(INCLUDE_LABELS);
const MEALS        = ['RO', 'BB', 'HB', 'FB', 'AI', 'UAI'];
const CURRENCIES   = ['AZN', 'USD', 'EUR'];
const MAX_HOTELS   = 10;

export interface TemplateHotel {
  name: string;
  stars: number;
  mealType: string;
  imageUrl: string;
  price: string;
  currency: string;
  priceType: 'per_person' | 'total';
  childPrice: string;
  note: string;
  city: string;
  country: string;
  catalogHotelId: string | null;
}

export interface OfferTemplateRow {
  id: string;
  name: string;
  destination: string;
  nights: number;
  adults: number;
  children: number;
  expiry_days: number;
  includes: string[];
  hotels: TemplateHotel[];
  note: string | null;
  created_by: string | null;
  created_at: string;
  can_delete?: boolean;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v: unknown, min: number, max: number, dflt: number) => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : dflt;
};

/** "1450", "1 450", "1450,5" → "1450", "1450", "1450.5"; anything else → "". */
export function cleanPrice(v: unknown): string {
  const raw = String(v ?? '').replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return '';
  return String(Number(raw));
}

/** Keep only known fields with sane values; drop hotel rows with no name. */
export function cleanTemplateHotels(input: unknown): TemplateHotel[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_HOTELS).flatMap((h): TemplateHotel[] => {
    if (!h || typeof h !== 'object') return [];
    const o = h as Record<string, unknown>;
    const name = str(o.name, 200);
    if (!name) return [];
    const price = cleanPrice(o.price);
    const imageUrl = str(o.imageUrl, 1000);
    return [{
      name,
      stars:          int(o.stars, 1, 5, 5),
      mealType:       MEALS.includes(String(o.mealType)) ? String(o.mealType) : 'AI',
      imageUrl:       /^https:\/\//.test(imageUrl) ? imageUrl : '',
      price,
      currency:       CURRENCIES.includes(String(o.currency)) ? String(o.currency) : 'AZN',
      priceType:      o.priceType === 'total' ? 'total' : 'per_person',
      childPrice:     cleanPrice(o.childPrice),
      note:           str(o.note, 1000),
      city:           str(o.city, 120),
      country:        str(o.country, 120),
      catalogHotelId: typeof o.catalogHotelId === 'string' && o.catalogHotelId ? o.catalogHotelId.slice(0, 64) : null,
    }];
  });
}

/** Validated template fields from a request body (name is checked by the caller). */
export function cleanTemplateBody(body: Record<string, unknown>) {
  return {
    name:        str(body.name, 120),
    destination: str(body.destination, 200),
    nights:      int(body.nights, 1, 60, 7),
    adults:      int(body.adults, 1, 20, 2),
    children:    int(body.children, 0, 20, 0),
    expiry_days: int(body.expiryDays, 1, 30, 3),
    includes:    Array.isArray(body.includes) ? body.includes.filter((k): k is string => typeof k === 'string' && INCLUDE_KEYS.includes(k)) : [],
    hotels:      cleanTemplateHotels(body.hotels),
    note:        str(body.note, 1000) || null,
  };
}

/** Lower-case and drop Azerbaijani/Turkish letters, so "dubay", "Dubay" and "DUBAY" match, and "seki" finds "Şəki". */
export function foldSearch(text: string): string {
  return text
    .toLocaleLowerCase('az')
    .replace(/[əä]/g, 'e').replace(/ı/g, 'i').replace(/i̇/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g')
    .replace(/\s+/g, ' ').trim();
}

/** Template search: every word must appear in the name, destination, or a hotel's name, city or country. */
export function matchesTemplate(t: Pick<OfferTemplateRow, 'name' | 'destination' | 'hotels'>, query: string): boolean {
  const words = foldSearch(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = foldSearch([
    t.name, t.destination,
    ...(t.hotels ?? []).flatMap(h => [h.name, h.city, h.country]),
  ].filter(Boolean).join(' '));
  return words.every(w => hay.includes(w));
}
