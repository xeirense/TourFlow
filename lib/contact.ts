/**
 * TourFlow's own sales / support contact. Payments are arranged by hand for
 * now (no online card payment yet), so every "start" or "upgrade" path leads
 * here. Env vars override the defaults.
 */
export const SUPPORT_WA    = process.env.NEXT_PUBLIC_SUPPORT_WA    || '+994517774545';
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'kheyransahuseynli@gmail.com';

/** Shown to people: +994 51 777 45 45 */
export function formatWa(n: string = SUPPORT_WA): string {
  const d = n.replace(/\D/g, '');
  const m = d.match(/^994(\d{2})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+994 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : n;
}

/** wa.me link with a prefilled message */
export function waLink(text: string, n: string = SUPPORT_WA): string {
  return `https://wa.me/${n.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}
