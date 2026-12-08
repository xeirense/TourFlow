import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { supabase as adminClient } from '@/lib/supabase';
import { agencyHasFeature, resolveAgency } from '@/lib/plan-server';
import { cleanTemplateBody, TEMPLATE_COLUMNS } from '@/lib/templates';

// ─── DELETE /api/templates/[id] ───────────────────────────────────────────────
// The owner may delete any of the agency's templates; a manager only the ones
// they saved.
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { id } = await params;
    const { agencyId, isOwner } = await resolveAgency(user.id);

    let q = adminClient.from('offer_templates').delete().eq('id', id).eq('agency_id', agencyId);
    if (!isOwner) q = q.eq('created_by', user.id);
    const { data: gone, error } = await q.select('id');

    if (error) {
      console.error('[DELETE /api/templates]', error.message);
      return NextResponse.json({ error: 'Şablon silinmədi' }, { status: 500 });
    }
    if (!gone?.length) {
      return NextResponse.json({ error: isOwner ? 'Şablon tapılmadı' : 'Yalnız özünüzün saxladığı şablonu silə bilərsiniz' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/templates]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}

// ─── PUT /api/templates/[id] — overwrite a template with the current offer ────
// Same rights as deleting: the owner any template, a manager only their own.
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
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

    const { id } = await params;
    const { agencyId, isOwner } = await resolveAgency(user.id);

    let q = adminClient.from('offer_templates').update(t).eq('id', id).eq('agency_id', agencyId);
    if (!isOwner) q = q.eq('created_by', user.id);
    const { data, error } = await q.select(TEMPLATE_COLUMNS).maybeSingle();

    if (error) {
      console.error('[PUT /api/templates]', error.message);
      return NextResponse.json({ error: 'Şablon yenilənmədi' }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: isOwner ? 'Şablon tapılmadı' : 'Yalnız özünüzün saxladığı şablonu yeniləyə bilərsiniz' }, { status: 404 });
    }
    return NextResponse.json({ ...data, can_delete: true });
  } catch (err) {
    console.error('[PUT /api/templates]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
