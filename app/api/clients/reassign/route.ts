import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerApi } from '@/lib/api-guard';

// ── POST /api/clients/reassign — bulk reassign clients from one manager to another ──
export async function POST(request: NextRequest) {
  try {
    const guard = await requireOwnerApi();
    if (!guard.ok) return guard.response;
    const { supabase } = guard;
    const user = { id: guard.userId };

    const { fromManagerId, toManagerId } = await request.json() as {
      fromManagerId: string;
      toManagerId: string | null;
    };

    if (!fromManagerId) {
      return NextResponse.json({ error: 'fromManagerId tələb olunur' }, { status: 400 });
    }

    // The new manager must be an active member of this owner's team
    if (toManagerId) {
      const { data: member } = await supabase
        .from('agency_members')
        .select('id')
        .eq('owner_id', user.id)
        .eq('member_user_id', toManagerId)
        .eq('status', 'active')
        .maybeSingle();
      if (!member && toManagerId !== user.id) {
        return NextResponse.json({ error: 'Bu menecer komandanızda deyil' }, { status: 403 });
      }
    }

    // Unassigned cards would be invisible to everyone but the owner's filter,
    // so "no manager" means the owner takes them
    const { data: moved, error } = await supabase
      .from('clients')
      .update({ assigned_manager_id: toManagerId ?? user.id })
      .eq('agency_owner_id', user.id)
      .eq('assigned_manager_id', fromManagerId)
      .select('id');

    if (error) throw error;

    return NextResponse.json({ ok: true, moved: moved?.length ?? 0 });
  } catch (err) {
    console.error('[POST /api/clients/reassign]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
