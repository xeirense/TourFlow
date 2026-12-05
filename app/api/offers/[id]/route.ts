import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { rowToOffer } from '@/lib/supabase';

/**
 * GET /api/offers/[id] — the offer for "Dublikat et". Signed-in only; RLS
 * returns it to its author and to the agency owner, nobody else. (Customers
 * see the offer on the public page, not through this API.)
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { id } = await params;
    const { data: row, error } = await supabase.from('offers').select('*').eq('id', id).maybeSingle();
    if (error) {
      console.error('[GET /api/offers/[id]]', error.message);
      return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
    }
    if (!row) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });
    return NextResponse.json(rowToOffer(row as Parameters<typeof rowToOffer>[0]));
  } catch (err) {
    console.error('[GET /api/offers/[id]]', err);
    return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
  }
}

/**
 * DELETE — the author deletes their offer; the owner may delete any offer of
 * the team (RLS "Owner deletes team offers"). A manager can't delete others'.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { id } = await params;
    const { data: deleted, error } = await supabase
      .from('offers')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) {
      console.error('[DELETE /api/offers/[id]]', error.message);
      return NextResponse.json({ error: 'Təklif silinmədi' }, { status: 500 });
    }
    if (!deleted?.length) return NextResponse.json({ error: 'Təklif tapılmadı və ya silmək icazəniz yoxdur' }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/offers/[id]]', err);
    return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
  }
}
