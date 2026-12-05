import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';

// ─── DELETE /api/templates/[id] ───────────────────────────────────────────────
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { id } = await params;

    const { data: gone, error } = await supabase
      .from('offer_templates')
      .delete()
      .eq('id', id)
      .eq('agency_id', user.id) // only their own
      .select('id');

    if (error) {
      console.error('[DELETE /api/templates]', error.message);
      return NextResponse.json({ error: 'Şablon silinmədi' }, { status: 500 });
    }
    if (!gone?.length) return NextResponse.json({ error: 'Şablon tapılmadı' }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
