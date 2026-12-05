// Built-in tour templates (Growth+, non-deletable). Shared by the offer form
// and the "Şablonlar" page.
export const SEED_TEMPLATES = [
  { id: 'seed-antalya',  name: 'Antalya 7 gecə',   destination: 'Antalya, Türkiyə',   nights: 7, includes: ['flight', 'hotel', 'meal', 'transfer'] },
  { id: 'seed-dubai',    name: 'Dubai 5 gecə',     destination: 'Dubai, BƏƏ',         nights: 5, includes: ['flight', 'hotel', 'meal'] },
  { id: 'seed-georgia',  name: 'Gürcüstan 3 gecə', destination: 'Tbilisi, Gürcüstan', nights: 3, includes: ['hotel', 'transfer'] },
  { id: 'seed-egypt',    name: 'Misir 7 gecə',     destination: 'Hurgada, Misir',     nights: 7, includes: ['flight', 'hotel', 'meal', 'transfer'] },
  { id: 'seed-maldives', name: 'Maldiv 7 gecə',    destination: 'Maldiv adaları',     nights: 7, includes: ['flight', 'hotel', 'meal', 'transfer', 'insurance'] },
];

export const INCLUDE_LABELS: Record<string, string> = {
  flight: 'Aviabilet', hotel: 'Otel', meal: 'Qidalanma', transfer: 'Transfer', insurance: 'Sığorta',
};
