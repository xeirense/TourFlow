// Access rules for agencies — mirrors public.agency_access_for() in v26.
//
// An agency may use TourFlow during its 14-day trial or while a confirmed
// payment covers today. Payments are confirmed by the platform admin by hand
// (no bank yet); each one moves paid_until forward by whole months, so the
// agency pays on the same day every month.

export interface BillingProfile {
  subscription_status: string | null;
  trial_ends_at:       string | null;
  paid_until:          string | null;
  is_admin?:           boolean | null;
}

export function hasAccess(p: BillingProfile | null, now = new Date()): boolean {
  if (!p) return false;
  if (p.is_admin) return true;
  if (p.subscription_status === 'trialing') return !!p.trial_ends_at && new Date(p.trial_ends_at) > now;
  if (p.subscription_status === 'active')   return !!p.paid_until    && new Date(p.paid_until)    > now;
  return false;
}

/** Same day of month, `months` later; the 31st becomes the month's last day. */
export function addMonths(from: Date, months: number): Date {
  const d   = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/**
 * New paid_until after a payment of `months`. A payment made while the agency
 * is still covered extends the current period (the payment day stays the same);
 * a payment after a lapse starts a new period from today.
 */
export function nextPaidUntil(current: string | null, months: number, now = new Date()): Date {
  const base = current && new Date(current) > now ? new Date(current) : now;
  return addMonths(base, months);
}

export type AccessState = 'trial' | 'paid' | 'trial_ended' | 'payment_due' | 'suspended';

export function accessState(p: BillingProfile | null, now = new Date()): AccessState {
  if (!p) return 'suspended';
  if (p.subscription_status === 'trialing') {
    return p.trial_ends_at && new Date(p.trial_ends_at) > now ? 'trial' : 'trial_ended';
  }
  if (p.subscription_status === 'active') {
    return p.paid_until && new Date(p.paid_until) > now ? 'paid' : 'payment_due';
  }
  return 'suspended';
}

/** Short Azerbaijani date: 8 yanvar 2027 */
export function azDate(iso: string | null): string {
  if (!iso) return '—';
  const m = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
  const d = new Date(new Date(iso).getTime() + 4 * 3_600_000); // Baku time (UTC+4)
  return `${d.getUTCDate()} ${m[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
