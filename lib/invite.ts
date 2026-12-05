import { supabase as adminClient } from './supabase';

export type InviteResult =
  | { sent: true }
  | { sent: false; reason: 'exists' | 'error'; message: string };

/**
 * E-mail a team invitation. Supabase sends it through the project's SMTP
 * (the same channel as the sign-up e-mails) using the "Invite user" template.
 * The link (/auth/confirm?type=invite) signs the person in and asks them to
 * choose a password; on their first page the pending invite is accepted and
 * they land in the agency as a manager.
 *
 * If the address already has a TourFlow account Supabase can't invite it;
 * that person joins the team automatically the next time they sign in.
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

  const { error } = await adminClient.auth.admin.inviteUserByEmail(email, {
    redirectTo: site ? `${site}/dashboard` : undefined,
    data: {
      manager_name: displayName?.trim() || undefined,
      agency_name:  owner?.agency_name?.trim() || 'Agentlik',
      invited_by:   owner?.manager_name?.trim() || 'Rəhbər',
    },
  });
  if (!error) return { sent: true };

  const msg = error.message ?? '';
  if (/already (been )?registered|already exists|email_exists/i.test(msg) || (error as { code?: string }).code === 'email_exists') {
    return {
      sent: false, reason: 'exists',
      message: 'Bu e-poçtla TourFlow hesabı artıq var. Həmin şəxs öz hesabına daxil olanda avtomatik komandanıza qoşulacaq.',
    };
  }
  console.error('[sendTeamInvite]', msg);
  return {
    sent: false, reason: 'error',
    message: 'Dəvət məktubu göndərilmədi. Bir az sonra “Dəvəti yenidən göndər” ilə yoxlayın və ya qoşulma linkini menecerə özünüz göndərin.',
  };
}
