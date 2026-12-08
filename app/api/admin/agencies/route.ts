import { NextRequest, NextResponse } from 'next/server';
import { supabase as adminClient } from '@/lib/supabase';
import { getPlatformAdmin } from '@/lib/platform-admin';
import { PLANS, type PlanTier } from '@/lib/planConfig';
import { nextPaidUntil } from '@/lib/billing';
import { loadAgencies } from '@/lib/platform-data';

export const dynamic = 'force-dynamic';

interface ProfileRow {
  id: string;
  agency_name: string | null;
  whatsapp: string | null;
  plan_tier: PlanTier | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  paid_until: string | null;
  is_admin: boolean | null;
  created_at: string | null;
}

/** GET /api/admin/agencies — every agency (owners only) with its access state, team and activity. */
export async function GET() {
  if (!(await getPlatformAdmin())) return NextResponse.json({ error: 'Admin icazəsi tələb olunur' }, { status: 403 });
  try {
    return NextResponse.json({ agencies: await loadAgencies() });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

type Action =
  | { action: 'pay'; agencyId: string; tier: PlanTier; months: number; amount?: number; note?: string }
  | { action: 'extend_trial'; agencyId: string; days: number }
  | { action: 'suspend'; agencyId: string };

/** POST /api/admin/agencies — confirm a payment, extend a trial or suspend an agency. */
export async function POST(request: NextRequest) {
  const admin = await getPlatformAdmin();
  if (!admin) return NextResponse.json({ error: 'Admin icazəsi tələb olunur' }, { status: 403 });

  const body = (await request.json().catch(() => null)) as Action | null;
  if (!body?.agencyId) return NextResponse.json({ error: 'Agentlik seçilməyib' }, { status: 400 });

  const { data: agency, error } = await adminClient.from('agency_profiles')
    .select('id, plan_tier, subscription_status, trial_ends_at, paid_until')
    .eq('id', body.agencyId).maybeSingle<Pick<ProfileRow, 'id' | 'plan_tier' | 'subscription_status' | 'trial_ends_at' | 'paid_until'>>();
  if (error || !agency) return NextResponse.json({ error: 'Agentlik tapılmadı' }, { status: 404 });

  const now = new Date();

  if (body.action === 'pay') {
    const months = Math.round(Number(body.months));
    if (!(body.tier in PLANS)) return NextResponse.json({ error: 'Plan düzgün deyil' }, { status: 400 });
    if (!(months >= 1 && months <= 12)) return NextResponse.json({ error: 'Ay sayı 1–12 olmalıdır' }, { status: 400 });
    const price  = PLANS[body.tier].price;
    const amount = body.amount != null && body.amount !== ('' as unknown) ? Number(body.amount) : price != null ? price * months : NaN;
    if (!(amount >= 0)) return NextResponse.json({ error: 'Məbləği yazın' }, { status: 400 });

    // A payment while still covered extends the period; after a lapse it starts today
    const current = agency.subscription_status === 'active' ? agency.paid_until : null;
    const until   = nextPaidUntil(current, months, now).toISOString();

    // Log the payment first: access opens only when the record is saved
    const { data: pay, error: payErr } = await adminClient.from('agency_payments').insert({
      agency_id: agency.id, plan_tier: body.tier, months, amount, paid_until: until,
      note: body.note?.trim() || null, created_by: admin.id,
    }).select('id').single();
    if (payErr || !pay) {
      console.error('[admin/agencies] payment insert', payErr?.message);
      return NextResponse.json({ error: `Ödəniş yazılmadı: ${payErr?.message ?? 'naməlum xəta'}` }, { status: 500 });
    }
    const { error: upErr } = await adminClient.from('agency_profiles')
      .update({ plan_tier: body.tier, subscription_status: 'active', paid_until: until })
      .eq('id', agency.id);
    if (upErr) {
      await adminClient.from('agency_payments').delete().eq('id', pay.id);
      return NextResponse.json({ error: `Giriş açılmadı: ${upErr.message}` }, { status: 500 });
    }
    return NextResponse.json({ ok: true, paid_until: until });
  }

  if (body.action === 'extend_trial') {
    const days = Math.round(Number(body.days));
    if (!(days >= 1 && days <= 30)) return NextResponse.json({ error: 'Gün sayı 1–30 olmalıdır' }, { status: 400 });
    const base  = agency.trial_ends_at && new Date(agency.trial_ends_at) > now ? new Date(agency.trial_ends_at) : now;
    const until = new Date(base.getTime() + days * 86_400_000).toISOString();
    const { error: upErr } = await adminClient.from('agency_profiles')
      .update({ subscription_status: 'trialing', trial_ends_at: until }).eq('id', agency.id);
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
    return NextResponse.json({ ok: true, trial_ends_at: until });
  }

  if (body.action === 'suspend') {
    const { error: upErr } = await adminClient.from('agency_profiles')
      .update({ subscription_status: 'canceled' }).eq('id', agency.id);
    if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Naməlum əməliyyat' }, { status: 400 });
}
