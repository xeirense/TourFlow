import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { requireOwnerApi } from '@/lib/api-guard';
import { sendTeamInvite } from '@/lib/invite';
import { profileNames } from '@/lib/role';
import {
  PLANS,
  getEffectivePlan,
  type ProfilePlanData,
} from '@/lib/planConfig';

// ─── GET /api/team — list team members for the current owner ──────────────────
export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { data, error } = await supabase
      .from('agency_members')
      .select('id, member_user_id, invited_email, display_name, role, status, created_at')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // The name the manager gave in their own profile wins over the invitation's
    const rows  = data ?? [];
    const names = await profileNames(rows.map(r => r.member_user_id).filter((x): x is string => !!x));
    return NextResponse.json(rows.map(r => ({ ...r, display_name: (r.member_user_id && names[r.member_user_id]) || r.display_name })));
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}

// ─── POST /api/team — invite or add a team member ────────────────────────────
export async function POST(request: NextRequest) {
  try {
    // Only the agency owner adds managers (a manager would otherwise create a
    // "team" under their own id)
    const guard = await requireOwnerApi();
    if (!guard.ok) return guard.response;
    const { supabase } = guard;
    const user = { id: guard.userId };

    // ── Plan / member-limit check ───────────────────────────────────────────
    const { data: profile } = await supabase
      .from('agency_profiles')
      .select('plan_tier, subscription_status, trial_ends_at, monthly_offers_used, monthly_reset_at')
      .eq('id', user.id)
      .maybeSingle<ProfilePlanData>();

    // Fail closed: without the owner's plan we can't know the seat limit
    if (!profile) {
      return NextResponse.json({ error: 'Plan məlumatı oxunmadı. Bir az sonra yenidən cəhd edin.' }, { status: 503 });
    }
    const p             = profile;
    const effectiveTier = getEffectivePlan(p);
    const plan          = PLANS[effectiveTier];

    if (plan.limits.memberLimit !== null) {
      const { count, error: countErr } = await supabase
        .from('agency_members')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', user.id);
      if (countErr) return NextResponse.json({ error: 'Komandanı oxumaq olmadı' }, { status: 503 });

      // +1 for the owner themselves
      const totalMembers = (count ?? 0) + 1;
      if (totalMembers >= plan.limits.memberLimit) {
        return NextResponse.json(
          {
            error:              `Komanda limiti dolub (${plan.limits.memberLimit} nəfər, rəhbər daxil). Daha çox menecer üçün planınızı yüksəldin.`,
            memberLimitReached: true,
            limit:              plan.limits.memberLimit,
          },
          { status: 403 },
        );
      }
    }

    const { email, displayName } = await request.json();

    if (typeof email !== 'string' || !email.trim()) {
      return NextResponse.json({ error: 'E-poçt tələb olunur' }, { status: 400 });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      return NextResponse.json({ error: 'E-poçt ünvanı düzgün deyil' }, { status: 400 });
    }
    if (guard.email && normalizedEmail === guard.email.toLowerCase()) {
      return NextResponse.json({ error: 'Özünüzü menecer kimi əlavə edə bilməzsiniz' }, { status: 400 });
    }

    // Check if already added
    const { data: existing } = await supabase
      .from('agency_members')
      .select('id')
      .eq('owner_id', user.id)
      .eq('invited_email', normalizedEmail)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ error: 'Bu email artıq komandaya əlavə edilib' }, { status: 409 });
    }

    // Try to find the user by email (via admin API if service key is available)
    // For now, insert with status 'invited' and no member_user_id
    const { data: member, error: insertError } = await supabase
      .from('agency_members')
      .insert({
        owner_id:       user.id,
        invited_email:  normalizedEmail,
        display_name:   typeof displayName === 'string' ? displayName.trim().slice(0, 80) || null : null,
        role:           'agent',
        status:         'invited',
        member_user_id: null,
      })
      .select()
      .single();

    if (insertError) {
      // The database enforces the same seat limit (two invites at once)
      if (/member limit/i.test(insertError.message)) {
        return NextResponse.json(
          { error: `Komanda limiti dolub (${plan.limits.memberLimit} nəfər, rəhbər daxil). Daha çox menecer üçün planınızı yüksəldin.`, memberLimitReached: true },
          { status: 403 },
        );
      }
      console.error('[POST /api/team] insert', insertError.message);
      return NextResponse.json({ error: 'Menecer əlavə edilmədi' }, { status: 500 });
    }

    // E-mail the invitation. The row is saved even if the e-mail fails; then
    // the owner gets a one-time link to send the manager themselves.
    const invite = await sendTeamInvite({ email: normalizedEmail, displayName: member.display_name, ownerId: user.id });
    return NextResponse.json(
      {
        ...member,
        emailSent:      invite.sent,
        emailError:     invite.sent ? null : invite.message,
        inviteLink:     invite.sent ? null : invite.link ?? null,
        // kept for the current UI
        inviteSent:     invite.sent,
        inviteExisting: invite.sent && !!invite.existing,
        inviteMessage:  invite.sent ? null : invite.message,
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
