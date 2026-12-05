import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerApi } from '@/lib/api-guard';
import { sendTeamInvite } from '@/lib/invite';

// ─── DELETE /api/team/[id] — remove a team member ────────────────────────────
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireOwnerApi();
    if (!guard.ok) return guard.response;
    const { supabase } = guard;
    const user = { id: guard.userId };

    const { id } = await params;

    const { data: removed, error } = await supabase
      .from('agency_members')
      .delete()
      .eq('id', id)
      .eq('owner_id', user.id)
      .select('member_user_id');

    if (error) {
      console.error('[DELETE /api/team]', error.message);
      return NextResponse.json({ error: 'Menecer silinmədi' }, { status: 500 });
    }
    if (!removed?.length) return NextResponse.json({ error: 'Tapılmadı' }, { status: 404 });

    // The removed manager's clients come back to the owner, so no lead is lost
    // and the ex-manager no longer sees them (RLS goes by assigned_manager_id)
    const exId = removed[0].member_user_id as string | null;
    let returned = 0;
    if (exId) {
      const { data: moved, error: moveErr } = await supabase
        .from('clients')
        .update({ assigned_manager_id: user.id })
        .eq('agency_owner_id', user.id)
        .eq('assigned_manager_id', exId)
        .select('id');
      if (moveErr) console.error('[DELETE /api/team] return clients', moveErr.message);
      returned = moved?.length ?? 0;
    }
    return NextResponse.json({ ok: true, clientsReturned: returned });
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}

// ─── POST /api/team/[id] — send the invitation e-mail again ──────────────────
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireOwnerApi();
    if (!guard.ok) return guard.response;
    const { supabase } = guard;
    const user = { id: guard.userId };
    const { id } = await params;

    const { data: member } = await supabase
      .from('agency_members')
      .select('invited_email, display_name, status')
      .eq('id', id)
      .eq('owner_id', user.id)
      .maybeSingle<{ invited_email: string; display_name: string | null; status: string }>();
    if (!member) return NextResponse.json({ error: 'Tapılmadı' }, { status: 404 });
    if (member.status === 'active') return NextResponse.json({ error: 'Bu menecer artıq komandadadır' }, { status: 400 });

    // A resend also restarts the 14-day acceptance window
    await supabase.from('agency_members').update({ invited_at: new Date().toISOString() }).eq('id', id).eq('owner_id', user.id);
    const invite = await sendTeamInvite({ email: member.invited_email, displayName: member.display_name, ownerId: user.id });
    if (!invite.sent) {
      return NextResponse.json(
        { error: invite.message, reason: invite.reason, emailSent: false, emailError: invite.message, inviteLink: invite.link ?? null },
        { status: invite.reason === 'exists' ? 409 : 502 },
      );
    }
    return NextResponse.json({ ok: true, existing: !!invite.existing });
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
