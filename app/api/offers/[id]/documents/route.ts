import { NextRequest, NextResponse } from 'next/server';
import { supabase as adminClient } from '@/lib/supabase';
import { DOC_LABELS, DOC_TYPES, canUseDocType, loadOfferForUser, type DocType } from '@/lib/documents';
import { agencyHasFeature } from '@/lib/plan-server';

type Params = { params: Promise<{ id: string }> };

/** GET — documents made for this offer (newest first) + which types the plan allows. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await loadOfferForUser(id);
  if (!ctx) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });
  const [{ data }, all] = await Promise.all([
    adminClient
      .from('documents')
      .select('id, type, version, fields, created_at')
      .eq('offer_id', id)
      .order('created_at', { ascending: false })
      .limit(50),
    agencyHasFeature(ctx.ownerId, 'documents'),
  ]);
  const allowed: Record<string, boolean> = {};
  for (const t of DOC_TYPES) allowed[t] = t === 'voucher' || all;
  return NextResponse.json({ offer: ctx.offer, documents: data ?? [], allowed });
}

/** POST { type, fields } — save a new version of a document; returns its id. */
export async function POST(request: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await loadOfferForUser(id);
  if (!ctx) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });

  const body = await request.json().catch(() => ({})) as { type?: string; fields?: Record<string, unknown> };
  const type = body.type as DocType;
  if (!DOC_TYPES.includes(type)) return NextResponse.json({ error: 'Yanlış sənəd növü' }, { status: 400 });
  if (!(await canUseDocType(ctx.ownerId, type))) {
    return NextResponse.json({ error: `${DOC_LABELS[type]} Growth planından aktivdir`, upgrade: true }, { status: 403 });
  }

  // only short text fields
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(body.fields ?? {})) {
    if (!/^[a-z_]{1,40}$/.test(k) || typeof v !== 'string') continue;
    fields[k] = v.slice(0, 2000);
  }

  const { data: last } = await adminClient
    .from('documents').select('version').eq('offer_id', id).eq('type', type)
    .order('version', { ascending: false }).limit(1).maybeSingle();
  const version = (last?.version ?? 0) + 1;

  const { data: doc, error } = await adminClient.from('documents').insert({
    offer_id: id, agency_id: ctx.ownerId, type, version, fields, created_by: ctx.userId,
  }).select('id, version').single();
  if (error || !doc) {
    console.error('[POST documents]', error?.message);
    return NextResponse.json({ error: 'Sənəd yaradılmadı' }, { status: 500 });
  }

  if (ctx.offer.client_id) {
    await adminClient.from('client_activities').insert({
      client_id: ctx.offer.client_id, type: 'document',
      payload: { text: `${DOC_LABELS[type]} hazırlandı (v${version}) — ${ctx.offer.destination}`, offer_id: id, document_id: doc.id },
    });
  }
  return NextResponse.json({ id: doc.id, version: doc.version }, { status: 201 });
}
