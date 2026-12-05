import { supabase as adminClient } from './supabase';

export type InviteResult =
  | { sent: true; existing?: boolean }
  | { sent: false; reason: 'exists' | 'error'; message: string; link?: string | null };

/**
 * When the e-mail can't be sent, a one-time link the owner can pass on
 * (WhatsApp etc.). Generated only after a failure: a new link replaces the
 * token of any e-mail sent earlier. Valid as long as the project's OTP expiry.
 */
async function fallbackLink(email: string, kind: 'invite' | 'magiclink', data?: Record<string, unknown>): Promise<string | null> {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
  if (!site) return null;
  const { data: out, error } = kind === 'invite'
    ? await adminClient.auth.admin.generateLink({ type: 'invite', email, options: { data } })
    : await adminClient.auth.admin.generateLink({ type: 'magiclink', email });
  const hash = out?.properties?.hashed_token;
  if (error || !hash) {
    console.error('[sendTeamInvite] fallback link', error?.message ?? 'no token');
    return null;
  }
  return `${site}/auth/confirm?token_hash=${encodeURIComponent(hash)}&type=${kind}`;
}

/**
 * E-mail a team invitation. Supabase sends it through the project's SMTP
 * (the same channel as the sign-up e-mails) using the "Invite user" template.
 * The link (/auth/confirm?type=invite) signs the person in and asks them to
 * choose a password; on their first page the pending invite is accepted and
 * they land in the agency as a manager.
 *
 * If the address already has a TourFlow account Supabase can't invite it, so
 * a one-time sign-in link ("Magic link" template) is sent instead: the person
 * signs in with it and joins the team on their first page.
 */
export async function sendTeamInvite(
  { email, displayName, ownerId }: { email: string; displayName: string | null; ownerId: string },
): Promise<InviteResult> {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
  const { data: owner } = await adminClient
    .from('agency_profiles')
    .select('agency_name, manager_name')
    .eq('id', ownerId)
    .maybeSingle<{ agency_name: string | null; manager_name: string | null }>();

  const meta = {
    manager_name: displayName?.trim() || undefined,
    agency_name:  owner?.agency_name?.trim() || 'Agentlik',
    invited_by:   owner?.manager_name?.trim() || 'Rəhbər',
  };
  const { error } = await adminClient.auth.admin.inviteUserByEmail(email, {
    redirectTo: site ? `${site}/dashboard` : undefined,
    data: meta,
  });
  if (!error) return { sent: true };

  const msg = error.message ?? '';
  if (/already (been )?registered|already exists|email_exists/i.test(msg) || (error as { code?: string }).code === 'email_exists') {
    const { error: otpErr } = await adminClient.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (!otpErr) return { sent: true, existing: true };
    console.error('[sendTeamInvite] magic link', otpErr.message);
    const rateLimited = /rate|seconds|security purposes/i.test(otpErr.message);
    return {
      sent: false, reason: 'exists',
      link: rateLimited ? null : await fallbackLink(email, 'magiclink'),
      message: rateLimited
        ? 'Məktub bir az əvvəl göndərilib. Bir dəqiqə sonra yenidən yoxlayın.'
        : 'Giriş linki e-poçtla göndərilmədi. Aşağıdakı linki menecerə özünüz göndərin, və ya o, öz hesabına daxil olanda komandanıza avtomatik qoşulacaq.',
    };
  }
  console.error('[sendTeamInvite]', msg);
  const rateLimited = /rate|seconds|security purposes/i.test(msg);
  const link = rateLimited ? null : await fallbackLink(email, 'invite', meta);
  return {
    sent: false, reason: 'error', link,
    message: link
      ? 'Dəvət məktubu göndərilmədi. Aşağıdakı qoşulma linkini menecerə özünüz göndərin (WhatsApp və s.) — link birdəfəlikdir.'
      : 'Dəvət məktubu göndərilmədi. Bir az sonra “Yenidən göndər” düyməsi ilə yoxlayın.',
  };
}
