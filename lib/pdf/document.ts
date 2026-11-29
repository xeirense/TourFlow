import { supabase as adminClient } from '../supabase';
import { fetchImage, loadLegal, type DocFields, type DocType, type OfferRow } from '../documents';
import { renderDocumentPdf } from './render';

export interface DocumentRow {
  id: string; offer_id: string; agency_id: string; type: DocType; version: number; fields: DocFields; created_at: string;
}

export async function loadDocument(docId: string): Promise<DocumentRow | null> {
  const { data } = await adminClient.from('documents').select('*').eq('id', docId).maybeSingle<DocumentRow>();
  return data ?? null;
}

/** Render a stored document to PDF bytes (offer, legal details and images loaded fresh). */
export async function renderStoredDocument(doc: DocumentRow): Promise<Buffer | null> {
  const { data: offer } = await adminClient.from('offers').select('*').eq('id', doc.offer_id).maybeSingle<OfferRow>();
  if (!offer) return null;
  const legal = await loadLegal(doc.agency_id);
  const [logo, stamp] = await Promise.all([fetchImage(offer.agency_logo), fetchImage(legal.stamp_url)]);
  return renderDocumentPdf({
    type: doc.type, docId: doc.id, version: doc.version, offer, legal,
    fields: doc.fields ?? {}, logo, stamp,
  });
}

export function pdfResponse(buf: Buffer, filename: string, download = false): Response {
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

export function pdfFilename(doc: DocumentRow, clientName?: string | null): string {
  const base = { contract: 'muqavile', receipt: 'odenis-qebzi', voucher: 'voucher', visa: 'viza-senedleri' }[doc.type];
  const who = (clientName ?? '').normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `${base}${who ? `-${who}` : ''}-${doc.id.slice(0, 6)}.pdf`;
}
