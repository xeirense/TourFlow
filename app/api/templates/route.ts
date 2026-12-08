import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { supabase as adminClient } from '@/lib/supabase';
import { agencyHasFeature, resolveAgency } from '@/lib/plan-server';
import { cleanTemplateBody, sameTemplateName, TEMPLATE_COLUMNS as COLUMNS } from '@/lib/templates';

// Templates belong to the agency: the owner and every manager see and use the
// same ones. The table is service-key only (v28), so every query here is
// scoped to the caller's agency by hand.

// ─── GET /api/templates — the agency's templates ──────────────────────────────
export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { agencyId, isOwner } = await resolveAgency(user.id);
    const { data, error } = await adminClient
      .from('offer_templates')
      .select(COLUMNS)
      .eq('agency_id', agencyId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      console.error('[GET /api/templates]', error.message);
      return NextResponse.json({ error: 'Şablonlar oxunmadı' }, { status: 500 });
    }
    // The owner may delete any template, a manager only the ones they saved
    return NextResponse.json((data ?? []).map(t => ({ ...t, can_delete: isOwner || t.created_by === user.id })));
  } catch (err) {
    console.error('[GET /api/templates]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}

// ─── POST /api/templates — save the current offer as a template ───────────────
export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    if (!(await agencyHasFeature(user.id, 'templates'))) {
      return NextResponse.json({ error: 'Şablonlar Growth planından aktivdir', upgrade: true }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Məlumat düzgün deyil' }, { status: 400 });
    const t = cleanTemplateBody(body as Record<string, unknown>);
    if (!t.name) return NextResponse.json({ error: 'Şablon adı tələb olunur' }, { status: 400 });

    const { agencyId } = await resolveAgency(user.id);

    // One name per template in an agency, so the list doesn't fill with copies
    const { data: names } = await adminClient.from('offer_templates').select('id, name').eq('agency_id', agencyId);
    const same = (names ?? []).find(n => sameTemplateName(n.name, t.name));
    if (same) {
      return NextResponse.json({ error: `“${same.name}” adlı şablon artıq var. Onu yeniləyin və ya başqa ad yazın.`, existingId: same.id }, { status: 409 });
    }

    const { data, error } = await adminClient
      .from('offer_templates')
      .insert({ ...t, agency_id: agencyId, created_by: user.id })
      .select(COLUMNS)
      .single();

    if (error) {
      console.error('[POST /api/templates]', error.message);
      return NextResponse.json({ error: 'Şablon saxlanmadı' }, { status: 500 });
    }
    return NextResponse.json({ ...data, can_delete: true }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/templates]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
