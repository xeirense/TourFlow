import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import type { ClientSource } from '@/lib/types';

// ── GET /api/clients — list clients for current agency ──────────────────────
export async function GET(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const q           = searchParams.get('q')?.trim()           ?? '';
    const phoneExact  = searchParams.get('phone_exact')?.trim() ?? '';
    const tag         = searchParams.get('tag')                 ?? '';
    const source      = searchParams.get('source')              ?? '';
    const limit       = Math.min(200, parseInt(searchParams.get('limit') ?? '100', 10));

    // Exact phone match check (create page): looks in the whole agency base,
    // so a manager also learns that a number is already someone else's card.
    if (phoneExact) {
      const { data: match, error } = await supabase.rpc('find_agency_client', { p_phone: phoneExact });
      if (error) throw error;
      return NextResponse.json(match ?? null);
    }

    let query = supabase
      .from('clients')
      .select(`
        id, full_name, phone, email, tags, source, budget_min, budget_max, currency,
        travelers, preferred_destinations, preferred_stars, preferred_meal,
        assigned_manager_id, created_at,
        offers(count)
      `)
      .or(`agency_owner_id.eq.${user.id},assigned_manager_id.eq.${user.id}`)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (q) {
      // Sanitize: strip PostgREST filter special chars to prevent injection
      const safeQ = q.replace(/[%,.()\[\]:]/g, '');
      if (safeQ) {
        query = query.or(`full_name.ilike.%${safeQ}%,phone.ilike.%${safeQ}%`);
      }
    }
    if (tag) {
      query = query.contains('tags', [tag]);
    }
    if (source) {
      query = query.eq('source', source);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json(data ?? []);
  } catch (err) {
    console.error('[GET /api/clients]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}

// ── POST /api/clients — add a client to the agency's base ──────────────────
// The card always belongs to the agency (the owner), whoever adds it; a
// manager's new card is assigned to that manager. One card per phone number:
// if the number is already in the base, nothing new is created and 409 returns
// the existing card so the offer can be linked to it.
export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const body = await request.json();
    const { fullName, phone, source, travelers } = body as {
      fullName:   string;
      phone?:     string;
      source?:    ClientSource;
      travelers?: { adults: number; children: number; child_ages: number[] };
    };

    if (!fullName?.trim()) {
      return NextResponse.json({ error: 'Müştərinin adı tələb olunur' }, { status: 400 });
    }

    const { data, error } = await supabase.rpc('save_agency_client', {
      p_full_name: fullName.trim(),
      p_phone:     phone?.trim() ?? '',
      p_travelers: travelers ?? { adults: 2, children: 0, child_ages: [] },
      p_source:    source ?? 'whatsapp',
    });
    if (error) throw error;

    const saved = data as {
      id: string; full_name: string; existed: boolean;
      assigned_name?: string | null; can_open?: boolean;
    };
    if (saved.existed) {
      return NextResponse.json(
        {
          error:        'duplicate_phone',
          existingId:   saved.id,
          existingName: saved.full_name,
          assignedName: saved.assigned_name ?? null,
          canOpen:      !!saved.can_open,
        },
        { status: 409 },
      );
    }
    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    console.error('[POST /api/clients]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
