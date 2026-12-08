/**
 * Document checklists the agency hands to travellers, per destination.
 *
 * These are GENERAL checklists of what agencies usually collect — not legal
 * advice. Entry rules change: every PDF repeats the disclaimer and the
 * "son yenilənmə" date. Edit the lists here when the rules change.
 */

export interface VisaChecklist {
  key:      string;
  country:  string;
  /** Short note on how entry usually works — keep it hedged */
  summary:  string;
  items:    string[];
}

export const VISA_LAST_UPDATED = '29.11.2026';

export const VISA_DISCLAIMER =
  'Bu siyahı ümumi məlumat üçündür. Giriş qaydaları dəyişə bilər — səfərdən əvvəl tələbləri ' +
  'müvafiq ölkənin səfirliyində və ya rəsmi saytında mütləq yoxlayın.';

const COMMON = [
  'Etibarlı xarici passport (qayıdış tarixindən sonra ən azı 6 ay etibarlı)',
  'Gediş-dönüş aviabilet bronu',
  'Otel bronu (voucher)',
  'Tibbi sığorta polisi',
];

export const VISA_CHECKLISTS: VisaChecklist[] = [
  {
    key: 'turkey', country: 'Türkiyə',
    summary: 'Azərbaycan vətəndaşları üçün qısamüddətli turist səfərləri adətən vizasızdır. Müddət və sənəd tələbini yoxlayın.',
    items: [...COMMON, '18 yaşadək uşaq tək və ya bir valideynlə səyahət edirsə — notarial razılıq'],
  },
  {
    key: 'uae', country: 'BƏƏ (Dubay)',
    summary: 'Turist vizası adətən səfərdən əvvəl agentlik və ya aviaşirkət vasitəsilə rəsmiləşdirilir.',
    items: [...COMMON, 'Passportun rəngli skan surəti', 'Ağ fonda rəngli fotoşəkil', 'Viza müraciət forması (agentlik doldurur)'],
  },
  {
    key: 'egypt', country: 'Misir',
    summary: 'Turist vizası çox vaxt elektron və ya gəlişdə rəsmiləşdirilir. Cari qaydanı yoxlayın.',
    items: [...COMMON, 'Viza rüsumu üçün nağd vəsait (USD)', 'Passportda ən azı 2 boş səhifə'],
  },
  {
    key: 'georgia', country: 'Gürcüstan',
    summary: 'Azərbaycan vətəndaşları üçün qısamüddətli səfərlər adətən vizasızdır.',
    items: ['Etibarlı passport və ya şəxsiyyət vəsiqəsi (qaydaya uyğun)', 'Otel bronu (voucher)', 'Tibbi sığorta polisi', 'Avtomobillə səfərdə — sürücülük vəsiqəsi və texniki passport'],
  },
  {
    key: 'schengen', country: 'Şengen ölkələri',
    summary: 'Şengen vizası tələb olunur. Müraciət səfirlik və ya viza mərkəzi vasitəsilə, əvvəlcədən edilir.',
    items: [
      ...COMMON.map(i => i.startsWith('Tibbi') ? 'Şengen ərazisini əhatə edən tibbi sığorta (minimum 30 000 €)' : i),
      'Viza müraciət forması',
      '2 ədəd 3.5×4.5 sm rəngli fotoşəkil',
      'İş yerindən arayış (vəzifə, maaş, məzuniyyət)',
      'Son 3–6 ayın bank hesabından çıxarış',
      'Əvvəlki vizaların surəti (varsa)',
    ],
  },
  {
    key: 'maldives', country: 'Maldiv adaları',
    summary: 'Turist icazəsi adətən gəlişdə verilir. Gəlişdən əvvəl onlayn səyahət bəyannaməsi tələb oluna bilər.',
    items: [...COMMON, 'Onlayn səyahət bəyannaməsi (gəlişdən əvvəl)', 'Qayıdış bileti və otel bronu təsdiqi'],
  },
];

/** Guess the checklist from an offer destination like "Antalya, Türkiyə" or "Dubay, BƏƏ" */
export function guessChecklist(destination: string): string {
  const d = destination.toLowerCase();
  if (/türk|antalya|istanbul|belek|kemer|alanya|bodrum/.test(d)) return 'turkey';
  if (/bəə|dubay|dubai|abu dabi|əmirlik/.test(d))               return 'uae';
  if (/misir|hurqada|hurgada|şarm|sharm/.test(d))                return 'egypt';
  if (/gürcü|tbilisi|batumi/.test(d))                            return 'georgia';
  if (/maldiv/.test(d))                                          return 'maldives';
  if (/ital|fransa|ispan|alman|yunan|çex|avstriya|şengen|paris|roma|barselona|praqa/.test(d)) return 'schengen';
  return 'turkey';
}
