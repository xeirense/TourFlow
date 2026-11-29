import { NextRequest, NextResponse } from 'next/server';
import { readShareToken } from '@/lib/doc-share';
import { loadDocument, pdfFilename, pdfResponse, renderStoredDocument } from '@/lib/pdf/document';

export const runtime = 'nodejs';

/** GET /d/<token> — public, time-limited PDF link sent to the client. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const docId = readShareToken(token);
  if (!docId) {
    return new NextResponse('Linkin müddəti bitib və ya link yanlışdır. Agentlikdən yeni link istəyin.', {
      status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const doc = await loadDocument(docId);
  if (!doc) return new NextResponse('Sənəd tapılmadı', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  let buf: Buffer | null = null;
  try { buf = await renderStoredDocument(doc); } catch (err) { console.error('[d/token]', err); }
  if (!buf) return new NextResponse('Sənəd hazırlanmadı', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return pdfResponse(buf, pdfFilename(doc));
}
