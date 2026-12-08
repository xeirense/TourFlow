import { supabase as adminClient } from './supabase';
import {
  PLANS,
  getEffectivePlan,
  type PlanFeatures,
  type ProfilePlanData,
} from './planConfig';

/**
 * The agency a user works for.
 *
 * The person who registered the agency is its owner (rəhbər); invited managers
 * are rows in agency_members. A manager's own profile row only holds their
 * name and WhatsApp — the plan, its limits and the agency name always come
 * from the owner's profile. Reads with the service key: RLS hides the owner's
 * profile from managers.
 */
export async function resolveAgency(userId: string): Promise<{ agencyId: string; isOwner: boolean }> {
  const { data, error } = await adminClient
    .from('agency_members')
    .select('owner_id')
    .eq('member_user_id', userId)
    .eq('status', 'active')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle<{ owner_id: string }>();
  // Fail closed: never fall back to "owner" when the team can't be read
  if (error) throw new Error(`[resolveAgency] ${error.message}`);
  return data?.owner_id
    ? { agencyId: data.owner_id, isOwner: false }
    : { agencyId: userId, isOwner: true };
}

export interface AgencyPlan {
  agencyId:   string;
  isOwner:    boolean;
  agencyName: string | null;
  planData:   ProfilePlanData | null;  // null when the owner's profile can't be read
}

/** The agency's plan for a signed-in user (owner or manager). */
export async function getAgencyPlan(userId: string): Promise<AgencyPlan> {
  const { agencyId, isOwner } = await resolveAgency(userId);
  const { data, error } = await adminClient
    .from('agency_profiles')
    .select('agency_name, plan_tier, subscription_status, trial_ends_at, monthly_offers_used, monthly_reset_at, paid_until')
    .eq('id', agencyId)
    .maybeSingle<ProfilePlanData & { agency_name: string | null }>();
  if (error) console.error('[getAgencyPlan] plan lookup failed', agencyId, error.message);
  return { agencyId, isOwner, agencyName: data?.agency_name ?? null, planData: data ?? null };
}

/**
 * Server-side plan check for an agency. The id may be the owner's or a
 * manager's (e.g. offers.agency_id of an offer a manager sent): it is resolved
 * to the agency first, so every member works under the owner's plan.
 * Reads with the service key so it also works for anonymous customer requests.
 * Use this in API routes — the UI hiding a button is not enough on its own.
 */
export async function agencyHasFeature(agencyOrMemberId: string, feature: keyof PlanFeatures): Promise<boolean> {
  let agencyId: string;
  try {
    ({ agencyId } = await resolveAgency(agencyOrMemberId));
  } catch (err) {
    console.error('[agencyHasFeature]', err);
    return false; // fail closed
  }
  const { data, error } = await adminClient
    .from('agency_profiles')
    .select('plan_tier, subscription_status, trial_ends_at, monthly_offers_used, monthly_reset_at')
    .eq('id', agencyId)
    .maybeSingle<ProfilePlanData>();
  // Fail closed: if the plan can't be read, treat the feature as unavailable
  if (error || !data) {
    console.error('[agencyHasFeature] plan lookup failed', agencyId, error?.message ?? 'no row');
    return false;
  }
  return PLANS[getEffectivePlan(data)].features[feature];
}
