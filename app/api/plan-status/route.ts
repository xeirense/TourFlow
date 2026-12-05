import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import {
  PLANS,
  getEffectivePlan,
  getTrialDaysLeft,
  DEFAULT_PLAN_DATA,
  nextMonthReset,
} from '@/lib/planConfig';
import { getAgencyPlan } from '@/lib/plan-server';
import { supabase as adminClient } from '@/lib/supabase';

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    // The agency's plan (the owner's) — the same for the owner and every manager
    const agency = await getAgencyPlan(user.id);
    const p = agency.planData ?? DEFAULT_PLAN_DATA;
    const effectiveTier = getEffectivePlan(p);
    const plan          = PLANS[effectiveTier];
    const trialDaysLeft = getTrialDaysLeft(p.trial_ends_at);

    // Reset monthly counter if stale (counter columns are write-protected: service key)
    let monthlyUsed = p.monthly_offers_used ?? 0;
    if (p.monthly_reset_at && new Date(p.monthly_reset_at) <= new Date()) {
      monthlyUsed = 0;
      await adminClient
        .from('agency_profiles')
        .update({ monthly_offers_used: 0, monthly_reset_at: nextMonthReset() })
        .eq('id', agency.agencyId);
    }

    return NextResponse.json({
      tier:               effectiveTier,
      originalTier:       p.plan_tier,
      status:             p.subscription_status,
      trialDaysLeft,
      monthlyOffersUsed:  monthlyUsed,
      monthlyOfferLimit:  plan.limits.monthlyOfferLimit,
      memberLimit:        plan.limits.memberLimit,
      features:           plan.features,
      isOwner:            agency.isOwner,
    });
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
