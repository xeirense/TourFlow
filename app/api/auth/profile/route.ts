import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { supabase as adminClient } from '@/lib/supabase';
import { resolveAgency } from '@/lib/plan-server';

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    // Use SSR client (carries user JWT → auth.uid() works in RLS)
    const { data: profile } = await supabase
      .from('agency_profiles')
      .select()
      .eq('id', user.id)
      .single();

    // A manager sends offers under the agency's name and logo (the owner's),
    // with their own name and WhatsApp.
    const { agencyId, isOwner } = await resolveAgency(user.id);
    if (!isOwner) {
      const { data: agency } = await adminClient
        .from('agency_profiles')
        .select('agency_name, agency_logo, plan_tier, subscription_status, trial_ends_at, monthly_offers_used, monthly_reset_at')
        .eq('id', agencyId)
        .maybeSingle();
      return NextResponse.json({
        ...(profile ?? { id: user.id }),
        // the agency's name, logo and plan (the owner's)
        ...(agency ?? {}),
        isOwner: false,
      });
    }
    return NextResponse.json({ ...(profile ?? { id: user.id }), isOwner: true });
  } catch (err) {
    console.error('[GET /api/auth/profile]', err);
    return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { agencyName, agencyLogo, whatsapp, managerName } = await request.json();

    // Only the owner sets the agency's name and logo; a manager saves their own
    // name and WhatsApp.
    const { isOwner } = await resolveAgency(user.id);
    if (!isOwner) {
      await supabase.from('agency_profiles').upsert({
        id:           user.id,
        whatsapp:     whatsapp?.trim()    || null,
        manager_name: managerName?.trim() || null,
      });
      return NextResponse.json({ ok: true });
    }

    // Use SSR client (carries user JWT → auth.uid() works in RLS)
    await supabase.from('agency_profiles').upsert({
      id:           user.id,
      agency_name:  agencyName?.trim()  || null,
      agency_logo:  agencyLogo?.trim()  || null,
      whatsapp:     whatsapp?.trim()    || null,
      manager_name: managerName?.trim() || null,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[PUT /api/auth/profile]', err);
    return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
  }
}
