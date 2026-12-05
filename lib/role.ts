import { cache } from 'react';
import { redirect } from 'next/navigation';
import { supabase as adminClient } from './supabase';
import { getAuth } from './auth';
import { resolveAgency } from './plan-server';

/**
 * Roles in an agency.
 *
 *  owner   — the person who registered the agency (rəhbər / dispatcher):
 *            plan, team, owner panel, analytics, assigning leads
 *  manager — invited by the owner: their own offers and the clients assigned
 *            to them
 */
export type Role = 'owner' | 'manager';

export interface CurrentUserRole {
  userId:        string;
  agencyOwnerId: string;
  role:          Role;
  email:         string | null;
}

/**
 * If the signed-in user's e-mail was invited to a team, join it now — before
 * anything decides whether they are an owner or a manager. Otherwise a
 * manager's first visit renders the owner's header (Rəhbər paneli, Komanda,
 * plan) because the layout ran before the invite was accepted.
 * One cheap lookup per request (React cache); the RPC runs only when an
 * invite is actually waiting.
 */
export const linkPendingInvite = cache(async (): Promise<void> => {
  const { supabase, user } = await getAuth();
  if (!user?.email) return;
  const { data } = await adminClient
    .from('agency_members')
    .select('id')
    .eq('invited_email', user.email.trim().toLowerCase())
    .is('member_user_id', null)
    .neq('owner_id', user.id)
    .limit(1);
  if (!data?.length) return;
  const { error } = await supabase.rpc('accept_team_invite');
  if (error) console.error('[linkPendingInvite]', error.message);
});

/** Signed-in user's role (server-side). Redirects to /login when signed out. */
export async function getCurrentUserRole(): Promise<CurrentUserRole> {
  const { user } = await getAuth();
  if (!user) redirect('/login');
  await linkPendingInvite();
  const { agencyId, isOwner } = await resolveAgency(user.id);
  return { userId: user.id, agencyOwnerId: agencyId, role: isOwner ? 'owner' : 'manager', email: user.email };
}

/** Owner-only pages: a manager is sent back to their offers. */
export async function requireOwner(): Promise<CurrentUserRole> {
  const me = await getCurrentUserRole();
  if (me.role !== 'owner') redirect('/dashboard');
  return me;
}

export interface TeamPerson {
  id:      string;
  name:    string;
  email:   string | null;
  isOwner: boolean;
}

/**
 * The owner and the active managers of an agency, with display names.
 * Service key: a manager can't read the team table, and the owner's name
 * lives on their profile.
 */
export async function getTeam(agencyOwnerId: string): Promise<TeamPerson[]> {
  const [{ data: owner }, { data: members }] = await Promise.all([
    adminClient.from('agency_profiles').select('manager_name').eq('id', agencyOwnerId).maybeSingle<{ manager_name: string | null }>(),
    adminClient
      .from('agency_members')
      .select('member_user_id, display_name, invited_email')
      .eq('owner_id', agencyOwnerId)
      .eq('status', 'active')
      .order('created_at', { ascending: true }),
  ]);
  const team: TeamPerson[] = [
    { id: agencyOwnerId, name: owner?.manager_name?.trim() || 'Rəhbər', email: null, isOwner: true },
  ];
  for (const m of (members ?? []) as { member_user_id: string | null; display_name: string | null; invited_email: string }[]) {
    if (!m.member_user_id) continue;
    team.push({ id: m.member_user_id, name: m.display_name?.trim() || m.invited_email, email: m.invited_email, isOwner: false });
  }
  return team;
}
