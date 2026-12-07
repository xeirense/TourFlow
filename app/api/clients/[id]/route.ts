import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { resolveAgency } from '@/lib/plan-server';
import { getTeam } from '@/lib/role';
import { notifyAssignment } from '@/lib/assign';

type Params = { params: Promise<{ id: string }> };

// ── GET /api/clients/[id] — get client + recent offers + activities ──────────
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { data: client, error } = await supabase
      .from('clients')
      .select('*')
      .eq('id', id)
      .or(`agency_owner_id.eq.${user.id},assigned_manager_id.eq.${user.id}`)
      .single();

    if (error || !client) return NextResponse.json({ error: 'Tapılmadı' }, { status: 404 });

    // Recent offers for this client — a manager also sees the ones sent before
    // the client was handed to them (read-only; RLS v24)
    const { data: offerRows } = await supabase
      .from('offers')
      .select('id, destination, date_range, hotels, created_at, views_count, status, customer_response, expires_at, agency_id')
      .eq('client_id', id)
      .order('created_at', { ascending: false })
      .limit(20);

    // Activities
    const { data: activities } = await supabase
      .from('client_activities')
      .select('*')
      .eq('client_id', id)
      .order('created_at', { ascending: false })
      .limit(50);

    // Reminders
    const { data: reminders } = await supabase
      .from('reminders')
      .select('*')
      .eq('client_id', id)
      .order('due_at', { ascending: true });

    // The assigned manager has now seen a lead the owner handed over
    const peek = req.nextUrl.searchParams.get('peek') === '1';
    if (!peek && client.is_new_assignment && client.assigned_manager_id === user.id) {
      await supabase.from('clients').update({ is_new_assignment: false }).eq('id', id);
      client.is_new_assignment = false;
    }

    // Who is responsible; the owner also gets the team to reassign to
    const { agencyId, isOwner } = await resolveAgency(user.id);
    const team = await getTeam(agencyId);
    const assignedName = team.find(t => t.id === client.assigned_manager_id)?.name ?? null;
    // Documents and edits stay with the sender (and the owner); others only read
    const offers = (offerRows ?? []).map(({ agency_id, ...o }) => ({
      ...o,
      canManage: isOwner || agency_id === user.id,
      sentBy: agency_id === user.id ? null : (team.find(t => t.id === agency_id)?.name ?? null),
    }));

    return NextResponse.json({
      client, offers, activities: activities ?? [], reminders: reminders ?? [],
      isOwner,
      assignedName,
      team: isOwner ? team.map(t => ({ id: t.id, name: t.isOwner ? `${t.name} (siz)` : t.name })) : [],
    });
  } catch (err) {
    console.error('[GET /api/clients/[id]]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}

// ── PATCH /api/clients/[id] — update client fields ──────────────────────────
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    // Verify ownership/assignment
    const { data: existing } = await supabase
      .from('clients')
      .select('id, assigned_manager_id')
      .eq('id', id)
      .or(`agency_owner_id.eq.${user.id},assigned_manager_id.eq.${user.id}`)
      .single<{ id: string; assigned_manager_id: string | null }>();

    if (!existing) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 403 });

    const body = await request.json();

    // Map camelCase → snake_case for update
    const patch: Record<string, unknown> = {};
    if (body.fullName              !== undefined) patch.full_name              = body.fullName;
    if (body.phone                 !== undefined) patch.phone                  = body.phone;
    if (body.email                 !== undefined) patch.email                  = body.email     || null;
    if (body.birthday              !== undefined) patch.birthday               = body.birthday  || null;
    if (body.notes                 !== undefined) patch.notes                  = body.notes     || null;
    if (body.tags                  !== undefined) patch.tags                   = body.tags;
    if (body.source                !== undefined) patch.source                 = body.source || null;
    if (body.budgetMin             !== undefined) patch.budget_min             = body.budgetMin ?? null;
    if (body.budgetMax             !== undefined) patch.budget_max             = body.budgetMax ?? null;
    if (body.currency              !== undefined) patch.currency               = body.currency;
    if (body.travelers             !== undefined) patch.travelers              = body.travelers;
    if (body.preferredDestinations !== undefined) patch.preferred_destinations = body.preferredDestinations;
    if (body.preferredStars        !== undefined) patch.preferred_stars        = body.preferredStars ?? null;
    if (body.preferredMeal         !== undefined) patch.preferred_meal         = body.preferredMeal  ?? null;
    if (body.interest              !== undefined) patch.interest               = body.interest?.trim() || null;
    // Only the owner hands a client to another manager (the DB enforces it too)
    const { isOwner } = await resolveAgency(user.id);
    const reassignTo: string | null | undefined = isOwner ? body.assignedManagerId : undefined;
    if (reassignTo !== undefined) patch.assigned_manager_id = reassignTo ?? null;
    if (body.doNotContact          !== undefined) patch.do_not_contact         = !!body.doNotContact;

    const { data, error } = await supabase.from('clients').update(patch).eq('id', id).select().single();
    if (error?.code === '23505') {
      // idx_clients_agency_phone: one card per phone number in the agency
      return NextResponse.json(
        { error: 'Bu nömrə artıq başqa müştəri kartında var. Bir nömrəyə bir kart olur.' },
        { status: 409 },
      );
    }
    if (error?.code === '42501') {
      return NextResponse.json({ error: 'Bu menecer agentliyinizin komandasında deyil' }, { status: 400 });
    }
    if (error) throw error;

    if (reassignTo && reassignTo !== existing.assigned_manager_id) {
      await notifyAssignment(supabase, { clientId: id, managerId: reassignTo, assignedBy: user.id });
    }
    return NextResponse.json(data);
  } catch (err) {
    console.error('[PATCH /api/clients/[id]]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
