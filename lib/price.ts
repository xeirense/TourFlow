// What a hotel variant costs the whole group. One rule for the customer page,
// the offer form and analytics, so they always show the same total.

export interface Priced {
  price?: number;
  priceType?: 'per_person' | 'total';
  /** Price of one child, same currency as `price`; only for per-person prices. Not set on older offers. */
  childPrice?: number | null;
}

/** Adults in "2 böyük, 1 uşaq"; 1 if not written. */
export function adultsOf(passengers: string | null | undefined): number {
  const m = (passengers ?? '').match(/(\d+)\s*böyük/);
  const n = m ? parseInt(m[1], 10) : 1;
  return n > 0 ? n : 1;
}

/** Children in "2 böyük, 1 uşaq (2–12)"; 0 if not written. */
export function childrenOf(passengers: string | null | undefined): number {
  const m = (passengers ?? '').match(/(\d+)\s*uşaq/);
  return m ? parseInt(m[1], 10) : 0;
}

/** True when the children are priced: a price was written for them (0 = free) and the offer has children. */
export function hasChildPrice(h: Priced, children: number): boolean {
  return h.priceType !== 'total' && children > 0 && typeof h.childPrice === 'number' && h.childPrice >= 0;
}

/** Price for the group: a package price as it is, else adults × price + children × child price. */
export function groupTotal(h: Priced, adults: number, children: number): number {
  const price = h.price ?? 0;
  if (h.priceType === 'total') return price;
  const kids = hasChildPrice(h, children) ? children * h.childPrice! : 0;
  return Math.round((price * adults + kids) * 100) / 100;
}
