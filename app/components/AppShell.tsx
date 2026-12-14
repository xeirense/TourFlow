import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/auth';
import {
  PLANS,
  getEffectivePlan,
  getTrialDaysLeft,
  DEFAULT_PLAN_DATA,
  type ProfilePlanData,
} from '@/lib/planConfig';
import AppHeader from './AppHeader';
import { getAgencyPlan } from '@/lib/plan-server';
import { linkPendingInvite } from '@/lib/role';
import { azDate } from '@/lib/billing';

interface ProfileRow extends ProfilePlanData {
  agency_name: string | null;
  is_admin:    boolean | null;
}

/** Shared chrome for every signed-in page: header + page background. */
export default async function AppShell({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await getAuth();
  if (!user) redirect('/login');
  await linkPendingInvite(); // an invited manager must never get the owner's header

  // The agency's name and plan always come from the owner's profile (the person
  // who registered the agency); a manager's own profile only holds their name.
  const [profileRes, teamRes, agency] = await Promise.all([
    supabase
      .from('agency_profiles')
      .select('agency_name, is_admin, manager_name')
      .eq('id', user.id)
      .maybeSingle<Pick<ProfileRow, 'agency_name' | 'is_admin'> & { manager_name: string | null }>(),
    supabase
      .from('agency_members')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', user.id),
    getAgencyPlan(user.id),
  ]);

  const profile  = profileRes.data;
  // The platform admin account works only on the platform dashboard
  if (profile?.is_admin) redirect('/admin');
  const planData = agency.planData ?? DEFAULT_PLAN_DATA;
  const tier     = getEffectivePlan(planData);
  const plan     = PLANS[tier];
  const daysLeft = getTrialDaysLeft(planData.trial_ends_at);
  const trialing = planData.subscription_status === 'trialing' && daysLeft > 0;
  const used     = planData.monthly_offers_used ?? 0;
  const limit    = plan.limits.monthlyOfferLimit;

  let planNote: string | null = null;
  let planUrgent = false;
  if (trialing) {
    planNote   = limit ? `Sınaq · ${daysLeft} gün · ${used}/${limit} təklif` : `Sınaq · ${daysLeft} gün`;
    planUrgent = daysLeft <= 3 || (!!limit && used >= limit * 0.8);
  } else if (planData.subscription_status === 'active' && planData.paid_until) {
    // Paid month: remind a few days before the next payment day
    const left = Math.ceil((new Date(planData.paid_until).getTime() - Date.now()) / 86_400_000);
    if (left <= 5) {
      planNote   = `Növbəti ödəniş: ${azDate(planData.paid_until)}`;
      planUrgent = true;
    }
  } else if (limit) {
    planNote   = `${used}/${limit} təklif`;
    planUrgent = used >= limit * 0.8;
  }

  return (
    <div className="min-h-screen bg-canvas lg:pl-60">
      <AppHeader
        agencyName={(agency.isOwner ? profile?.agency_name : agency.agencyName) || user.email || 'Agentlik'}
        planLabel={plan.name}
        planNote={planNote}
        planUrgent={planUrgent}
        isAdmin={!!profile?.is_admin}
        teamCount={teamRes.count ?? 0}
        isOwner={agency.isOwner}
        hasOwnerPanel={plan.features.adminPanel}
        userName={profile?.manager_name?.trim() || user.email || 'Hesab'}
      />
      {children}
    </div>
  );
}
