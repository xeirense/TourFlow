import { supabase as adminClient } from './supabase';
import { getAuth } from './auth';
import { agencyHasFeature, resolveAgency } from './plan-server';

export type DocType = 'contract' | 'receipt' | 'voucher' | 'visa';
export const DOC_TYPES: DocType[] = ['contract', 'receipt', 'voucher', 'visa'];

export const DOC_LABELS: Record<DocType, string> = {
  contract: 'Müqavilə',
  receipt:  'Ödəniş qəbzi',
  voucher:  'Voucher',
  visa:     'Viza sənədləri siyahısı',
};

export interface OfferHotel {
  name: string; stars?: number; mealType?: string; price?: number;
  currency?: string; priceType?: string; city?: string; country?: string;
}

export interface OfferRow {
  id: string; agency_id: string | null; agency_name: string | null; agency_logo: string | null;
  manager_name: string | null; manager_whatsapp: string; client_name: string; client_phone: string | null;
  client_id: string | null; destination: string; date_range: string | null; nights: number | null;
  passengers: string | null; includes: string[] | null; hotels: OfferHotel[]; selected_hotel: string | null;
}

export interface AgencyLegal {
  legal_name: string | null; voen: string | null; address: string | null; license_no: string | null;
  bank_details: string | null; director_name: string | null; phone: string | null; email: string | null;
  stamp_url: string | null; contract_template: string | null;
}

export const EMPTY_LEGAL: AgencyLegal = {
  legal_name: null, voen: null, address: null, license_no: null, bank_details: null,
  director_name: null, phone: null, email: null, stamp_url: null, contract_template: null,
};

/** Fields typed by the manager before generating, per document type. */
export type DocFields = Record<string, string>;

export const DEFAULT_CONTRACT_TEMPLATE = `TURİST XİDMƏTLƏRİNİN GÖSTƏRİLMƏSİ HAQQINDA MÜQAVİLƏ

Bu müqavilə {{date}} tarixində bir tərəfdən {{agency_legal_name}} (VÖEN: {{agency_voen}}), direktor {{director_name}} şəxsində (bundan sonra "Agentlik"), digər tərəfdən {{client_name}} (passport: {{passport_no}}) (bundan sonra "Sifarişçi") arasında bağlanmışdır.

1. MÜQAVİLƏNİN PREDMETİ
1.1. Agentlik Sifarişçi üçün aşağıdakı turist xidmətlərini təşkil edir: {{destination}}, {{dates}} ({{nights}} gecə), otel: {{hotel}}, qidalanma: {{meal}}, səyahətçilər: {{travelers}}.
1.2. Paketə daxildir: {{includes}}.

2. QİYMƏT VƏ ÖDƏNİŞ QAYDASI
2.1. Xidmətlərin ümumi dəyəri: {{total}}.
2.2. Sifarişçi avans olaraq {{deposit}} ödəmişdir. Qalıq məbləğ {{remaining}} ən gec {{remaining_due}} tarixinədək ödənilməlidir.

3. TƏRƏFLƏRİN ÖHDƏLİKLƏRİ
3.1. Agentlik bronları vaxtında təsdiqləməyi və Sifarişçiyə səyahət sənədlərini (voucher, bilet) təqdim etməyi öhdəsinə götürür.
3.2. Sifarişçi səyahət üçün tələb olunan sənədləri (passport, viza, sığorta) vaxtında təqdim etməyə və giriş qaydalarına əməl etməyə cavabdehdir.

4. LƏĞVETMƏ ŞƏRTLƏRİ
4.1. Səfərə 30 gündən çox qalmış ləğv edildikdə faktiki çəkilmiş xərclər (aviabilet, otel cərimələri) çıxılmaqla vəsait qaytarılır.
4.2. Səfərə 30 gündən az qalmış ləğvdə qaytarılan məbləğ otel və aviaşirkətin ləğvetmə şərtlərinə uyğun müəyyən edilir.

5. YEKUN MÜDDƏALAR
5.1. Müqavilə iki nüsxədə tərtib olunur və imzalandığı andan qüvvəyə minir.
5.2. Mübahisələr danışıqlar yolu ilə, razılıq əldə olunmadıqda Azərbaycan Respublikasının qanunvericiliyinə uyğun həll edilir.`;

export const TEMPLATE_PLACEHOLDERS = [
  'client_name', 'passport_no', 'destination', 'dates', 'nights', 'hotel', 'meal', 'travelers', 'includes',
  'total', 'deposit', 'remaining', 'remaining_due', 'agency_legal_name', 'agency_voen', 'director_name', 'date',
];

/** Replace {{key}} placeholders; unknown keys stay visible so a typo is noticed. */
export function fillTemplate(tpl: string, values: Record<string, string>): string {
  return tpl.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k: string) => (values[k] !== undefined && values[k] !== '' ? values[k] : '______'));
}

/** The agency owner behind an offer: the offer's creator, or the owner of the team they belong to. */
export async function agencyOwnerOf(creatorId: string): Promise<string> {
  // Throws when the team can't be read (fail closed) instead of guessing "owner"
  return (await resolveAgency(creatorId)).agencyId;
}

/**
 * Loads an offer the signed-in user may work with (their own, or one made by
 * someone in the same agency), plus the agency owner id. null = no access.
 */
export async function loadOfferForUser(offerId: string): Promise<{ offer: OfferRow; ownerId: string; userId: string } | null> {
  const { user } = await getAuth();
  if (!user) return null;
  const { data: offer } = await adminClient.from('offers').select('*').eq('id', offerId).maybeSingle<OfferRow>();
  if (!offer?.agency_id) return null;
  let ownerId: string, me: { agencyId: string; isOwner: boolean };
  try {
    [ownerId, me] = await Promise.all([agencyOwnerOf(offer.agency_id), resolveAgency(user.id)]);
  } catch (err) {
    console.error('[loadOfferForUser]', err);
    return null;
  }
  if (me.agencyId !== ownerId) return null;
  // A manager works only with their own offers; the owner with the whole team's
  if (!me.isOwner && offer.agency_id !== user.id) return null;
  return { offer, ownerId, userId: user.id };
}

export async function canUseDocType(ownerId: string, type: DocType): Promise<boolean> {
  if (type === 'voucher') return true;                    // every plan
  return agencyHasFeature(ownerId, 'documents');          // Growth and above
}

export async function loadLegal(ownerId: string): Promise<AgencyLegal> {
  const { data } = await adminClient.from('agency_legal').select('*').eq('owner_id', ownerId).maybeSingle<AgencyLegal>();
  return data ?? EMPTY_LEGAL;
}

/** Download an image for the PDF (png/jpeg only); null if missing or unsupported. */
export async function fetchImage(url: string | null | undefined): Promise<{ data: Buffer; format: 'png' | 'jpg' } | null> {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50) return { data: buf, format: 'png' };
    if (buf[0] === 0xff && buf[1] === 0xd8) return { data: buf, format: 'jpg' };
    return null;
  } catch {
    return null;
  }
}

export function money(v: string | number | undefined | null, currency = 'AZN'): string {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  if (!isFinite(n)) return '';
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₼';
  return `${n.toLocaleString('az-AZ', { maximumFractionDigits: 2 })} ${sym}`;
}

export function todayAz(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}
