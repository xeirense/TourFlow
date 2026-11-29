import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import type { ActivityType } from '@/lib/types';

type Params = { params: Promise<{ id: string }> };

const MANUAL_TYPES: ActivityType[] = ['note', 'call', 'paid', 'trip_done'];

// ── POST /api/clients/[id]/activities — add an activity ─────────────────────
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: clientId } = await params;
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    // Verify access
    const { data: client } = await supabase
      .from('clients')
      .select('id')
      .eq('id', clientId)
      .or(`agency_owner_id.eq.${user.id},assigned_manager_id.eq.${user.id}`)
      .single();

    if (!client) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 403 });

    const { type, payload } = await request.json() as { type: ActivityType; payload?: Record<string, unknown> };

    // Only events a person records by hand; offer events are written by the system
    if (!MANUAL_TYPES.includes(type)) return NextResponse.json({ error: 'Yanlış qeyd növü' }, { status: 400 });

    const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
    if ((type === 'note' || type === 'call') && !text) {
      return NextResponse.json({ error: 'Qeyd boş ola bilməz' }, { status: 400 });
    }
    if (text.length > 2000) return NextResponse.json({ error: 'Qeyd 2000 simvoldan uzun ola bilməz' }, { status: 400 });

    // Author is set on the server — the browser cannot sign a note as someone else
    const { data: me } = await supabase.from('agency_profiles').select('manager_name').eq('id', user.id).maybeSingle();
    const authorName = me?.manager_name?.trim() || user.email?.split('@')[0] || 'Menecer';

    const { data, error } = await supabase.from('client_activities').insert({
      client_id: clientId,
      type,
      payload:   { text, author_id: user.id, author_name: authorName },
    }).select().single();

    if (error) throw error;
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    console.error('[POST /api/clients/[id]/activities]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}

// ── DELETE /api/clients/[id]/activities?activityId=… — remove a note ─────────
// The author can delete their own note; the agency owner can delete any note.
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id: clientId } = await params;
    const activityId = request.nextUrl.searchParams.get('activityId');
    if (!activityId) return NextResponse.json({ error: 'activityId tələb olunur' }, { status: 400 });

    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { data: client } = await supabase
      .from('clients')
      .select('id, agency_owner_id')
      .eq('id', clientId)
      .or(`agency_owner_id.eq.${user.id},assigned_manager_id.eq.${user.id}`)
      .single();
    if (!client) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 403 });

    const { data: act } = await supabase
      .from('client_activities')
      .select('id, type, payload')
      .eq('id', activityId)
      .eq('client_id', clientId)
      .maybeSingle();
    if (!act || !['note', 'call'].includes(act.type)) return NextResponse.json({ error: 'Qeyd tapılmadı' }, { status: 404 });

    const authorId = (act.payload as { author_id?: string } | null)?.author_id;
    const isOwner  = client.agency_owner_id === user.id;
    if (!isOwner && authorId !== user.id) {
      return NextResponse.json({ error: 'Yalnız öz qeydinizi silə bilərsiniz' }, { status: 403 });
    }

    const { error } = await supabase.from('client_activities').delete().eq('id', activityId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/clients/[id]/activities]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
