import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { sendTeamInvite } from '@/lib/invite';

// ─── DELETE /api/team/[id] — remove a team member ────────────────────────────
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { id } = await params;

    const { error } = await supabase
      .from('agency_members')
      .delete()
      .eq('id', id)
      .eq('owner_id', user.id); // RLS: only owner can delete

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ ok: true });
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
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });
    const { id } = await params;

    const { data: member } = await supabase
      .from('agency_members')
      .select('invited_email, display_name, status')
      .eq('id', id)
      .eq('owner_id', user.id)
      .maybeSingle<{ invited_email: string; display_name: string | null; status: string }>();
    if (!member) return NextResponse.json({ error: 'Tapılmadı' }, { status: 404 });
    if (member.status === 'active') return NextResponse.json({ error: 'Bu menecer artıq komandadadır' }, { status: 400 });

    const invite = await sendTeamInvite({ email: member.invited_email, displayName: member.display_name, ownerId: user.id });
    if (!invite.sent) return NextResponse.json({ error: invite.message, reason: invite.reason }, { status: invite.reason === 'exists' ? 409 : 502 });
    return NextResponse.json({ ok: true, existing: !!invite.existing });
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
