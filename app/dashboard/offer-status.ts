// Shared by the server page and the client list (a 'use client' module can't export plain values to the server)
export type OfferStatusKey = '' | 'contact' | 'waiting' | 'viewed' | 'responded' | 'selected';

export const OFFER_STATUS: { key: OfferStatusKey; label: string }[] = [
  { key: '',          label: 'Hamısı' },
  { key: 'contact',   label: 'Əlaqə gözləyir' },
  { key: 'waiting',   label: 'Açılmayıb' },
  { key: 'viewed',    label: 'Baxılıb' },
  { key: 'responded', label: 'Cavab verib' },
  { key: 'selected',  label: 'Otel seçib' },
];
