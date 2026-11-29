import { NextRequest, NextResponse } from 'next/server';
import { loadOfferForUser } from '@/lib/documents';
import { loadDocument } from '@/lib/pdf/document';
import { makeShareToken } from '@/lib/doc-share';

/** POST — a 7-day public link to the PDF, plus a WhatsApp link to the client's phone. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await loadDocument(id);
  if (!doc) return NextResponse.json({ error: 'Sənəd tapılmadı' }, { status: 404 });
  const ctx = await loadOfferForUser(doc.offer_id);
  if (!ctx) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 403 });

  const { token, expiresAt } = makeShareToken(doc.id);
  const url = `${request.nextUrl.origin}/d/${token}`;
  const names: Record<string, string> = { contract: 'müqavilə', receipt: 'ödəniş qəbzi', voucher: 'voucher', visa: 'viza sənədləri siyahısı' };
  const text = `Salam ${ctx.offer.client_name}! ${ctx.offer.destination} səfəriniz üçün ${names[doc.type]}: ${url}`;
  const phone = (ctx.offer.client_phone ?? '').replace(/\D/g, '');
  const whatsapp = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  return NextResponse.json({ url, expiresAt: expiresAt.toISOString(), whatsapp, hasPhone: !!phone });
}
