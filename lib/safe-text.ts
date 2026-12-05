/** Offer ids are short hex/alnum strings; anything else is rejected before a query. */
export function validOfferId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(id);
}

/** Escape text that goes into an HTML e-mail (customer names, hotel names…). */
export function esc(s: string | null | undefined): string {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
