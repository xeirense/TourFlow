import React from 'react';
import path from 'path';
import { Document, Page, Text, View, Image, StyleSheet, Font, renderToBuffer } from '@react-pdf/renderer';
import { MEAL_LABELS, type MealType } from '../types';
import { VISA_CHECKLISTS, VISA_DISCLAIMER, VISA_LAST_UPDATED } from '../visa-checklists';
import {
  DEFAULT_CONTRACT_TEMPLATE, DOC_LABELS, fillTemplate, money, todayAz,
  type AgencyLegal, type DocFields, type DocType, type OfferHotel, type OfferRow,
} from '../documents';

// Noto Sans covers every Azerbaijani letter (ə ğ ı ö ü ş ç) and ₼
const FONT_DIR = path.join(process.cwd(), 'assets', 'fonts');
Font.register({
  family: 'Noto',
  fonts: [
    { src: path.join(FONT_DIR, 'NotoSans-Regular.ttf') },
    { src: path.join(FONT_DIR, 'NotoSans-Bold.ttf'), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback(word => [word]);

const INK = '#0B0F17', MUTED = '#5B6477', LINE = '#DDE2EB', BRAND = '#2F54D1', SOFT = '#F4F6FA';

const s = StyleSheet.create({
  page:      { fontFamily: 'Noto', fontSize: 10, color: INK, paddingTop: 40, paddingBottom: 56, paddingHorizontal: 44, lineHeight: 1.45 },
  header:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: 14, borderBottomWidth: 2, borderBottomColor: INK },
  brandRow:  { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo:      { width: 44, height: 44, objectFit: 'contain' },
  logoBox:   { width: 44, height: 44, borderRadius: 8, backgroundColor: INK, color: '#FFFFFF', fontSize: 18, fontWeight: 700, textAlign: 'center', paddingTop: 10 },
  agency:    { fontSize: 14, fontWeight: 700, lineHeight: 1.3, marginBottom: 2 },
  small:     { fontSize: 8.5, color: MUTED },
  title:     { fontSize: 17, fontWeight: 700, marginTop: 22, marginBottom: 6, lineHeight: 1.3 },
  subtitle:  { fontSize: 9.5, color: MUTED, marginBottom: 16 },
  section:   { marginTop: 14 },
  h:         { fontSize: 10.5, fontWeight: 700, marginBottom: 6, color: INK },
  row:       { flexDirection: 'row', borderBottomWidth: 0.7, borderBottomColor: LINE, paddingVertical: 5 },
  label:     { width: '36%', color: MUTED },
  value:     { width: '64%', fontWeight: 700 },
  box:       { backgroundColor: SOFT, borderRadius: 6, padding: 12 },
  para:      { marginBottom: 6, textAlign: 'justify' },
  sigRow:    { flexDirection: 'row', justifyContent: 'space-between', marginTop: 34 },
  sigCol:    { width: '45%' },
  sigLine:   { borderTopWidth: 0.8, borderTopColor: INK, marginTop: 30, paddingTop: 4, fontSize: 8.5, color: MUTED },
  stamp:     { position: 'absolute', width: 90, height: 90, objectFit: 'contain', left: 40, top: -10, opacity: 0.9 },
  footer:    { position: 'absolute', bottom: 24, left: 44, right: 44, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: MUTED },
  item:      { flexDirection: 'row', gap: 8, marginBottom: 6 },
  check:     { width: 10, height: 10, borderWidth: 1, borderColor: INK, marginTop: 2 },
  bigTotal:  { fontSize: 20, fontWeight: 700, color: BRAND, lineHeight: 1.35 },
});

export interface RenderInput {
  type:    DocType;
  docId:   string;
  version: number;
  offer:   OfferRow;
  legal:   AgencyLegal;
  fields:  DocFields;
  logo:    { data: Buffer; format: 'png' | 'jpg' } | null;
  stamp:   { data: Buffer; format: 'png' | 'jpg' } | null;
}

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View style={s.row} wrap={false}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.value}>{value}</Text>
    </View>
  );
}

function pickHotel(offer: OfferRow, f: DocFields): OfferHotel | undefined {
  const i = parseInt(f.hotel_index ?? '', 10);
  if (isFinite(i) && offer.hotels[i]) return offer.hotels[i];
  return offer.hotels.find(h => h.name === offer.selected_hotel) ?? offer.hotels[0];
}

function mealLabel(m?: string) {
  return m ? (MEAL_LABELS[m as MealType] ?? m) : '';
}

function Header({ inp }: { inp: RenderInput }) {
  const { offer, legal, logo } = inp;
  const name = offer.agency_name || legal.legal_name || 'Agentlik';
  const contact = [legal.phone || offer.manager_whatsapp, legal.email].filter(Boolean).join(' · ');
  return (
    <View style={s.header} fixed>
      <View style={s.brandRow}>
        {logo
          ? <Image style={s.logo} src={{ data: logo.data, format: logo.format }} />
          : <Text style={s.logoBox}>{(name.replace(/[^\p{L}]/gu, '').charAt(0) || 'A').toUpperCase()}</Text>}
        <View>
          <Text style={s.agency}>{name}</Text>
          {legal.legal_name && legal.legal_name !== name && <Text style={s.small}>{legal.legal_name}</Text>}
          {contact ? <Text style={s.small}>{contact}</Text> : null}
        </View>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        {legal.voen ? <Text style={s.small}>VÖEN: {legal.voen}</Text> : null}
        {legal.license_no ? <Text style={s.small}>Lisenziya: {legal.license_no}</Text> : null}
        {legal.address ? <Text style={[s.small, { maxWidth: 200, textAlign: 'right' }]}>{legal.address}</Text> : null}
      </View>
    </View>
  );
}

function Footer({ inp }: { inp: RenderInput }) {
  return (
    <View style={s.footer} fixed>
      <Text>{DOC_LABELS[inp.type]} · № {inp.docId.slice(0, 8).toUpperCase()}-{inp.version}</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages} · TourFlow ilə hazırlanıb`} />
    </View>
  );
}

function Signatures({ inp, left, right }: { inp: RenderInput; left: string; right: string }) {
  return (
    <View style={s.sigRow} wrap={false}>
      <View style={s.sigCol}>
        {inp.stamp && <Image style={s.stamp} src={{ data: inp.stamp.data, format: inp.stamp.format }} />}
        <Text style={s.sigLine}>{left}</Text>
      </View>
      <View style={s.sigCol}>
        <Text style={s.sigLine}>{right}</Text>
      </View>
    </View>
  );
}

function Contract({ inp }: { inp: RenderInput }) {
  const { offer, legal, fields: f } = inp;
  const hotel = pickHotel(offer, f);
  const cur = f.currency || hotel?.currency || 'AZN';
  const total = parseFloat((f.total ?? '').replace(',', '.'));
  const deposit = parseFloat((f.deposit ?? '').replace(',', '.'));
  const remaining = isFinite(total) ? (isFinite(deposit) ? total - deposit : total) : NaN;
  const values: Record<string, string> = {
    client_name: f.client_full_name || offer.client_name,
    passport_no: f.passport_no ?? '',
    destination: offer.destination,
    dates: offer.date_range ?? '',
    nights: offer.nights ? String(offer.nights) : '',
    hotel: hotel ? `${hotel.name}${hotel.stars ? ` (${hotel.stars}*)` : ''}` : '',
    meal: mealLabel(hotel?.mealType),
    travelers: f.travelers || offer.passengers || '',
    includes: (offer.includes ?? []).map(k => ({ flight: 'aviabilet', hotel: 'otel', meal: 'qidalanma', transfer: 'transfer', insurance: 'tibbi sığorta' } as Record<string, string>)[k] ?? k).join(', '),
    total: isFinite(total) ? money(total, cur) : '',
    deposit: isFinite(deposit) ? money(deposit, cur) : money(0, cur),
    remaining: isFinite(remaining) ? money(remaining, cur) : '',
    remaining_due: f.remaining_due ?? '',
    agency_legal_name: legal.legal_name || offer.agency_name || '',
    agency_voen: legal.voen ?? '',
    director_name: legal.director_name ?? '',
    date: todayAz(),
  };
  const text = fillTemplate(legal.contract_template || DEFAULT_CONTRACT_TEMPLATE, values);
  const paragraphs = text.split(/\n+/).map(p => p.trim()).filter(Boolean);
  return (
    <>
      <Text style={s.title}>Müqavilə № {inp.docId.slice(0, 6).toUpperCase()}</Text>
      <Text style={s.subtitle}>{todayAz()} · {offer.destination}</Text>
      {paragraphs.map((p, i) => (
        <Text key={i} style={i === 0 ? s.h : /^\d+\.\s/.test(p) && p === p.toUpperCase() ? [s.h, { marginTop: 8 }] : s.para}>{p}</Text>
      ))}
      <View style={[s.section, s.box]} wrap={false}>
        <Row label="Sifarişçi" value={values.client_name} />
        <Row label="Passport" value={[f.passport_no, f.passport_expiry && `etibarlıdır: ${f.passport_expiry}`].filter(Boolean).join(' · ')} />
        <Row label="Doğum tarixi" value={f.birth_date} />
        <Row label="Telefon" value={offer.client_phone} />
        <Row label="Bank rekvizitləri" value={legal.bank_details} />
      </View>
      <Signatures inp={inp} left={`Agentlik: ${legal.director_name || ''}`} right={`Sifarişçi: ${values.client_name}`} />
    </>
  );
}

function Receipt({ inp }: { inp: RenderInput }) {
  const { offer, legal, fields: f } = inp;
  const cur = f.currency || 'AZN';
  const methods: Record<string, string> = { cash: 'Nağd', card: 'Bank kartı', transfer: 'Bank köçürməsi' };
  return (
    <>
      <Text style={s.title}>Ödəniş qəbzi № {inp.docId.slice(0, 6).toUpperCase()}</Text>
      <Text style={s.subtitle}>{f.paid_at || todayAz()}</Text>
      <View style={[s.box, { marginBottom: 14 }]}>
        <Text style={s.small}>Ödənilən məbləğ</Text>
        <Text style={s.bigTotal}>{money(f.amount, cur) || '—'}</Text>
      </View>
      <Row label="Ödəyən" value={f.payer_name || offer.client_name} />
      <Row label="Ödəniş üsulu" value={methods[f.method ?? ''] ?? f.method} />
      <Row label="Təyinat" value={f.purpose || `Tur paketi: ${offer.destination}${offer.date_range ? `, ${offer.date_range}` : ''}`} />
      <Row label="Tarix" value={f.paid_at || todayAz()} />
      <Row label="Qalıq borc" value={f.balance ? money(f.balance, cur) : undefined} />
      <Row label="Qəbul edən" value={offer.manager_name || legal.director_name} />
      <Signatures inp={inp} left="Agentlik (imza, möhür)" right="Ödəyən (imza)" />
    </>
  );
}

function Voucher({ inp }: { inp: RenderInput }) {
  const { offer, legal, fields: f } = inp;
  const hotel = pickHotel(offer, f);
  const names = (f.traveler_names ?? '').split('\n').map(n => n.trim()).filter(Boolean);
  return (
    <>
      <Text style={s.title}>Otel voucher-i</Text>
      <Text style={s.subtitle}>Bron nömrəsi: {f.booking_ref || inp.docId.slice(0, 8).toUpperCase()}</Text>
      <View style={[s.box, { marginBottom: 14 }]}>
        <Text style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.35, marginBottom: 3 }}>{hotel?.name ?? '—'}</Text>
        <Text style={s.small}>{[hotel?.stars ? `${hotel.stars} ulduz` : '', hotel?.city, offer.destination].filter(Boolean).join(' · ')}</Text>
      </View>
      <Row label="Giriş" value={f.check_in || offer.date_range} />
      <Row label="Çıxış" value={f.check_out} />
      <Row label="Gecə sayı" value={offer.nights ? String(offer.nights) : undefined} />
      <Row label="Otaq" value={f.room_type} />
      <Row label="Qidalanma" value={mealLabel(f.meal || hotel?.mealType)} />
      <Row label="Səyahətçilər" value={f.travelers || offer.passengers} />
      {names.length > 0 && (
        <View style={s.section}>
          <Text style={s.h}>Qonaqların adları</Text>
          {names.map((n, i) => <Text key={i}>{i + 1}. {n}</Text>)}
        </View>
      )}
      <View style={[s.section, s.box]} wrap={false}>
        <Text style={s.h}>Əlaqə</Text>
        <Text>{offer.agency_name || legal.legal_name}{offer.manager_name ? ` · ${offer.manager_name}` : ''}</Text>
        <Text>{[legal.phone || offer.manager_whatsapp, legal.email].filter(Boolean).join(' · ')}</Text>
      </View>
      <Text style={[s.small, { marginTop: 12 }]}>Bu voucher-i otelə qeydiyyat zamanı təqdim edin.</Text>
    </>
  );
}

function Visa({ inp }: { inp: RenderInput }) {
  const { offer, fields: f } = inp;
  const list = VISA_CHECKLISTS.find(c => c.key === f.country) ?? VISA_CHECKLISTS[0];
  const names = (f.traveler_names ?? '').split('\n').map(n => n.trim()).filter(Boolean);
  return (
    <>
      <Text style={s.title}>Səfər üçün sənədlər — {list.country}</Text>
      <Text style={s.subtitle}>{offer.destination}{offer.date_range ? ` · ${offer.date_range}` : ''} · {f.client_full_name || offer.client_name}</Text>
      <View style={[s.box, { marginBottom: 14 }]}><Text>{list.summary}</Text></View>
      <Text style={s.h}>Hazırlanmalı sənədlər</Text>
      {list.items.map((it, i) => (
        <View key={i} style={s.item} wrap={false}>
          <View style={s.check} />
          <Text style={{ flex: 1 }}>{it}</Text>
        </View>
      ))}
      {f.extra && (
        <View style={s.section}>
          <Text style={s.h}>Əlavə qeyd</Text>
          <Text>{f.extra}</Text>
        </View>
      )}
      {names.length > 0 && (
        <View style={s.section}>
          <Text style={s.h}>Səyahətçilər</Text>
          {names.map((n, i) => <Text key={i}>{i + 1}. {n}</Text>)}
        </View>
      )}
      <Text style={[s.small, { marginTop: 18 }]}>Son yenilənmə: {VISA_LAST_UPDATED}. {VISA_DISCLAIMER}</Text>
    </>
  );
}

export async function renderDocumentPdf(inp: RenderInput): Promise<Buffer> {
  const body = inp.type === 'contract' ? <Contract inp={inp} />
    : inp.type === 'receipt' ? <Receipt inp={inp} />
    : inp.type === 'voucher' ? <Voucher inp={inp} />
    : <Visa inp={inp} />;
  const doc = (
    <Document title={`${DOC_LABELS[inp.type]} — ${inp.offer.client_name}`} author={inp.offer.agency_name ?? 'TourFlow'} creator="TourFlow">
      <Page size="A4" style={s.page}>
        <Header inp={inp} />
        {body}
        <Footer inp={inp} />
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
