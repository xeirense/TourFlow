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
  fullName:      string;
  agencyName:    string;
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
  return resolveRole(user.id, user.email ?? null);
}

/**
 * Role, name and agency of a user. Cached per request. Fail-closed: if the
 * membership or profile can't be read, the user is sent to /login instead of
 * being treated as an owner.
 */
const resolveRole = cache(async (userId: string, email: string | null): Promise<CurrentUserRole> => {
  let agencyId: string, isOwner: boolean;
  try {
    ({ agencyId, isOwner } = await resolveAgency(userId));
  } catch (err) {
    console.error('[getCurrentUserRole]', err);
    redirect('/login');
  }
  const [{ data: me, error: meErr }, { data: agency }, { data: membership }] = await Promise.all([
    adminClient.from('agency_profiles').select('manager_name').eq('id', userId).maybeSingle<{ manager_name: string | null }>(),
    adminClient.from('agency_profiles').select('agency_name').eq('id', agencyId).maybeSingle<{ agency_name: string | null }>(),
    isOwner
      ? Promise.resolve({ data: null })
      : adminClient.from('agency_members').select('display_name').eq('owner_id', agencyId).eq('member_user_id', userId).maybeSingle<{ display_name: string | null }>(),
  ]);
  if (meErr) { console.error('[getCurrentUserRole]', meErr.message); redirect('/login'); }
  const fullName = me?.manager_name?.trim() || membership?.display_name?.trim() || email || '';
  return {
    userId, agencyOwnerId: agencyId, role: isOwner ? 'owner' : 'manager', email,
    fullName, agencyName: agency?.agency_name?.trim() || 'Agentlik',
  };
});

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
/**
 * The name each person gave in their own profile ("Profilim"). It wins over the
 * name the owner typed in the invitation, so a person is called the same
 * everywhere — in their greeting, in the owner's lists and in assignments.
 */
export async function profileNames(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data } = await adminClient.from('agency_profiles').select('id, manager_name').in('id', ids);
  const out: Record<string, string> = {};
  for (const p of (data ?? []) as { id: string; manager_name: string | null }[]) {
    const n = p.manager_name?.trim();
    if (n) out[p.id] = n;
  }
  return out;
}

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
  const rows  = (members ?? []) as { member_user_id: string | null; display_name: string | null; invited_email: string }[];
  const names = await profileNames(rows.map(m => m.member_user_id).filter((x): x is string => !!x));
  for (const m of rows) {
    if (!m.member_user_id) continue;
    team.push({ id: m.member_user_id, name: names[m.member_user_id] || m.display_name?.trim() || m.invited_email, email: m.invited_email, isOwner: false });
  }
  return team;
}

/** Cards per person in the agency: all assigned, and the ones not opened yet. */
export async function getTeamLoad(agencyOwnerId: string): Promise<Record<string, { clients: number; unopened: number }>> {
  const { data } = await adminClient
    .from('clients')
    .select('assigned_manager_id, is_new_assignment')
    .eq('agency_owner_id', agencyOwnerId)
    .not('assigned_manager_id', 'is', null)
    .limit(10000);
  const load: Record<string, { clients: number; unopened: number }> = {};
  for (const c of (data ?? []) as { assigned_manager_id: string; is_new_assignment: boolean }[]) {
    const l = (load[c.assigned_manager_id] ??= { clients: 0, unopened: 0 });
    l.clients++;
    if (c.is_new_assignment) l.unopened++;
  }
  return load;
}
