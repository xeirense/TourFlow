/**
 * One way to write a person's name everywhere (tables, badges, dropdowns,
 * activity rows): the full "Ad Soyad", with "(Siz)" only for the signed-in user.
 */
export function personLabel(name: string | null | undefined, isMe = false): string {
  const n = (name ?? '').trim() || 'Adsız';
  return isMe ? `${n} (Siz)` : n;
}
