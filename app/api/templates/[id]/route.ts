import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { supabase as adminClient } from '@/lib/supabase';
import { resolveAgency } from '@/lib/plan-server';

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
