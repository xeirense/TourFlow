import { NextRequest, NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { RECOVERY_COOKIE } from '@/lib/recovery';

/**
 * GET /auth/confirm?token_hash=…&type=recovery
 *
 * Target of the e-mail links (see the Supabase "Reset password" template).
 * Verifies the one-time token on the server, which works on any device or
 * browser — unlike the PKCE flow, which only works in the browser that
 * requested the e-mail. For password recovery it also sets a short-lived
 * httpOnly cookie that /api/auth/update-password requires, so a new password
 * can only be set by someone who opened the e-mail link.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const type      = searchParams.get('type') as EmailOtpType | null;

  if (!tokenHash || !type) {
    return NextResponse.redirect(`${origin}/reset-password?error=invalid`);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });

  if (error) {
    console.error('[auth/confirm]', error.message);
    const target = type === 'recovery' ? '/reset-password?error=expired' : '/login?error=link_expired';
    return NextResponse.redirect(`${origin}${target}`);
  }

  // Recovery: choose a new password. Team invitation: choose the first one.
  if (type === 'recovery' || type === 'invite') {
    if (type === 'invite' && data.user) {
      const meta = (data.user.user_metadata ?? {}) as { manager_name?: string };
      if (meta.manager_name) {
        const { error: upErr } = await supabase.from('agency_profiles')
          .update({ manager_name: meta.manager_name }).eq('id', data.user.id).is('manager_name', null);
        if (upErr) console.error('[auth/confirm] invite profile', upErr.message);
      }
    }
    const res = NextResponse.redirect(`${origin}/reset-password${type === 'invite' ? '?invite=1' : ''}`);
    res.cookies.set(RECOVERY_COOKIE, '1', {
      httpOnly: true,
      secure:   origin.startsWith('https'),
      sameSite: 'lax',
      path:     '/',
      maxAge:   15 * 60, // 15 minutes to choose a new password
    });
    return res;
  }

  // Sign-up confirmation: the profile could not be filled at sign-up (no
  // session yet), so copy the agency name and WhatsApp saved on the user.
  const user = data.user;
  if (user && (type === 'signup' || type === 'email')) {
    const meta = (user.user_metadata ?? {}) as { agency_name?: string; whatsapp?: string; manager_name?: string };
    const { data: profile } = await supabase
      .from('agency_profiles')
      .select('agency_name, whatsapp, manager_name')
      .eq('id', user.id)
      .maybeSingle();
    const patch: Record<string, string> = {};
    if (!profile?.agency_name && meta.agency_name) patch.agency_name = meta.agency_name;
    if (!profile?.whatsapp    && meta.whatsapp)    patch.whatsapp    = meta.whatsapp;
    if (!profile?.manager_name && meta.manager_name) patch.manager_name = meta.manager_name;
    if (Object.keys(patch).length) {
      const { error: upErr } = await supabase.from('agency_profiles').update(patch).eq('id', user.id);
      if (upErr) console.error('[auth/confirm] profile', upErr.message);
    }
  }

  return NextResponse.redirect(`${origin}/dashboard`);
}
