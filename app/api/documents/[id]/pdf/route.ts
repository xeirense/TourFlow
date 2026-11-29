import { NextRequest, NextResponse } from 'next/server';
import { loadOfferForUser } from '@/lib/documents';
import { loadDocument, pdfFilename, pdfResponse, renderStoredDocument } from '@/lib/pdf/document';

export const runtime = 'nodejs';

/** GET — the PDF of a document, for people in the agency that owns it. ?download=1 saves it. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await loadDocument(id);
  if (!doc) return NextResponse.json({ error: 'Sənəd tapılmadı' }, { status: 404 });
  const ctx = await loadOfferForUser(doc.offer_id);
  if (!ctx) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 403 });
  let buf: Buffer | null = null;
  try {
    buf = await renderStoredDocument(doc);
  } catch (err) {
    console.error('[documents/pdf]', err);
    return NextResponse.json({ error: 'PDF hazırlanmadı', detail: String((err as Error)?.stack ?? err).slice(0, 800) }, { status: 500 });
  }
  if (!buf) return NextResponse.json({ error: 'PDF hazırlanmadı' }, { status: 500 });
  return pdfResponse(buf, pdfFilename(doc, ctx.offer.client_name), request.nextUrl.searchParams.get('download') === '1');
}
