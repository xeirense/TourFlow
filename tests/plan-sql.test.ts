import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANS, getEffectivePlan } from '../lib/planConfig';

// The database enforces seat limits too (agency_member_limit in V23). The
// numbers there must stay equal to PLANS — the single source of truth.
test('SQL seat limits match PLANS', () => {
  const sql = readFileSync(new URL('../supabase/migrations/v23_backend_audit.sql', import.meta.url), 'utf8');
  const fn = sql.slice(sql.indexOf('FUNCTION public.agency_member_limit'));
  for (const tier of ['starter', 'growth', 'pro', 'enterprise'] as const) {
    const m = fn.match(new RegExp(`WHEN '${tier}'\\s+THEN (\\d+|NULL)`));
    assert.ok(m, `no SQL limit for ${tier}`);
    const sqlLimit = m![1] === 'NULL' ? null : Number(m![1]);
    assert.equal(sqlLimit, PLANS[tier].limits.memberLimit, `${tier} seat limit`);
  }
});

test('plan limits per the pricing page', () => {
  assert.equal(PLANS.starter.limits.memberLimit, 2);
  assert.equal(PLANS.starter.limits.monthlyOfferLimit, null);
  assert.equal(PLANS.growth.limits.memberLimit, 5);
  assert.equal(PLANS.growth.limits.monthlyOfferLimit, null);
  assert.equal(PLANS.pro.limits.memberLimit, 12);
  assert.equal(PLANS.pro.features.adminPanel, true);
  assert.equal(PLANS.starter.features.documents, true);
  assert.equal(PLANS.growth.features.documents, true);
});

test('effective plan: expired trial, canceled and unknown tiers fall to Starter', () => {
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  assert.equal(getEffectivePlan({ plan_tier: 'pro', subscription_status: 'trialing', trial_ends_at: future }), 'pro');
  assert.equal(getEffectivePlan({ plan_tier: 'pro', subscription_status: 'trialing', trial_ends_at: past }), 'starter');
  assert.equal(getEffectivePlan({ plan_tier: 'pro', subscription_status: 'canceled', trial_ends_at: null }), 'starter');
  assert.equal(getEffectivePlan({ plan_tier: 'growth', subscription_status: 'active', trial_ends_at: null }), 'growth');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  assert.equal(getEffectivePlan({ plan_tier: 'gold' as any, subscription_status: 'active', trial_ends_at: null }), 'starter');
});
