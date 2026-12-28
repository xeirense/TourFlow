import { NextRequest, NextResponse, after } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { supabase as adminClient } from '@/lib/supabase';
import {
  PLANS,
  getEffectivePlan,
} from '@/lib/planConfig';
import { getAgencyPlan } from '@/lib/plan-server';
import type { OfferInput } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    // ── Auth ───────────────────────────────────────────────────────────────────
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });
    }

    // ── Plan / limit check ─────────────────────────────────────────────────────
    // The agency's plan (the owner's), shared by every manager; the monthly
    // offer limit counts the whole agency's offers.
    const agency = await getAgencyPlan(user.id);
    // Fail closed: no plan → no offer (never fall back to a trial plan)
    if (!agency.planData) {
      return NextResponse.json({ error: 'Plan məlumatı oxunmadı. Bir az sonra yenidən cəhd edin.' }, { status: 503 });
    }
    const p             = agency.planData;
    const effectiveTier = getEffectivePlan(p);
    const plan          = PLANS[effectiveTier];
    const monthlyLimit  = plan.limits.monthlyOfferLimit;

    // ── Validation ─────────────────────────────────────────────────────────────
    const body = (await request.json()) as OfferInput;

    if ((body as { parentOfferId?: string }).parentOfferId && !plan.features.alternativeOffer) {
      return NextResponse.json(
        { error: 'Alternativ təklif Growth planından aktivdir', upgrade: true },
        { status: 403 },
      );
    }

    if (!body.managerWhatsapp?.trim()) {
      return NextResponse.json({ error: 'Menecerin WhatsApp nömrəsi tələb olunur' }, { status: 400 });
    }
    if (!body.clientName?.trim()) {
      return NextResponse.json({ error: 'Müştərinin adı tələb olunur' }, { status: 400 });
    }
    if (!body.destination?.trim()) {
      return NextResponse.json({ error: 'İstiqamət tələb olunur' }, { status: 400 });
    }
    if (!body.hotels?.length) {
      return NextResponse.json({ error: 'Ən azı bir otel əlavə edin' }, { status: 400 });
    }
    if (body.hotels.length > 5) {
      return NextResponse.json({ error: 'Maksimum 5 otel əlavə edilə bilər' }, { status: 400 });
    }
    // A child price goes into the customer's total: only a real amount is accepted
    if (body.hotels.some(h => h.childPrice != null && !(typeof h.childPrice === 'number' && Number.isFinite(h.childPrice) && h.childPrice >= 0))) {
      return NextResponse.json({ error: 'Uşaq qiyməti düzgün deyil' }, { status: 400 });
    }

    // ── Monthly limit: reserve one offer atomically (no race between managers)
    if (monthlyLimit !== null) {
      const { data: quota, error: qErr } = await adminClient.rpc('consume_offer_quota', {
        p_agency_id: agency.agencyId, p_limit: monthlyLimit,
      });
      if (qErr) {
        console.error('[POST /api/offers] quota', qErr.message);
        return NextResponse.json({ error: 'Limit yoxlanmadı. Bir az sonra yenidən cəhd edin.' }, { status: 503 });
      }
      const q = quota as { allowed: boolean; used: number };
      if (!q.allowed) {
        return NextResponse.json(
          {
            error: agency.isOwner
              ? `Aylıq ${monthlyLimit} təklif limitinə çatdınız. Limitsiz təklif üçün Growth paketinə keçin.`
              : `Agentliyin aylıq ${monthlyLimit} təklif limiti dolub. Rəhbərə müraciət edin.`,
            limitReached: true,
            used:  q.used,
            limit: monthlyLimit,
          },
          { status: 403 },
        );
      }
    }
    const releaseQuota = async () => {
      if (monthlyLimit === null) return;
      const { error: rErr } = await adminClient.rpc('release_offer_quota', { p_agency_id: agency.agencyId });
      if (rErr) console.error('[POST /api/offers] release quota', rErr.message);
    };

    // A manager always sends under the agency's own name and logo (the owner's
    // profile) — the form can't put another brand on the customer's page.
    let agencyName = body.agencyName ?? null;
    let agencyLogo = body.agencyLogo ?? null;
    if (!agency.isOwner) {
      const { data: brand } = await adminClient
        .from('agency_profiles').select('agency_name, agency_logo').eq('id', agency.agencyId)
        .maybeSingle<{ agency_name: string | null; agency_logo: string | null }>();
      agencyName = brand?.agency_name?.trim() || agencyName;
      agencyLogo = brand?.agency_logo || null;
    }

    // ── Insert via SECURITY DEFINER RPC ───────────────────────────────────────
    const { data: offerId, error } = await supabase.rpc('create_offer', {
      p_agency_id:        user.id,
      p_agency_name:      agencyName,
      p_agency_logo:      agencyLogo,
      p_manager_name:     body.managerName     ?? null,
      p_manager_whatsapp: body.managerWhatsapp,
      p_client_name:      body.clientName,
      p_destination:      body.destination,
      p_date_range:       body.dateRange       ?? '',
      p_nights:           body.nights          ?? 0,
      p_passengers:       body.passengers      ?? '',
      p_includes:         body.includes        ?? [],
      p_hotels:           body.hotels,
    });

    if (error) {
      console.error('[POST /api/offers] RPC error:', error.message);
      await releaseQuota();
      return NextResponse.json({ error: 'Təklif yaradılmadı' }, { status: 500 });
    }

    // ── Set extra V3 fields + increment offer counter ─────────────────────────
    if (offerId) {
      const patch: Record<string, unknown> = { created_by: user.id };
      if ((body as { parentOfferId?: string }).parentOfferId) {
        patch.parent_offer_id = (body as { parentOfferId?: string }).parentOfferId;
      }
      if ((body as { clientPhone?: string }).clientPhone?.trim()) {
        patch.client_phone = (body as { clientPhone?: string }).clientPhone!.trim();
      }
      // Link only a client / parent offer this user can actually see (RLS):
      // an id from another agency is ignored
      const wantClient = (body as { clientId?: string }).clientId?.trim();
      if (wantClient) {
        const { data: c } = await supabase.from('clients').select('id').eq('id', wantClient).maybeSingle();
        if (c) patch.client_id = wantClient;
      }
      if (patch.parent_offer_id) {
        const { data: po } = await supabase.from('offers').select('id').eq('id', patch.parent_offer_id as string).maybeSingle();
        if (!po) delete patch.parent_offer_id;
      }
      const expiryDays = Math.min(30, Math.max(1, (body as { expiryDays?: number }).expiryDays ?? 3));
      patch.expires_at = new Date(Date.now() + expiryDays * 86_400_000).toISOString();

      const { error: patchErr } = await supabase
        .from('offers')
        .update(patch)
        .eq('id', offerId)
        .eq('agency_id', user.id);
      if (patchErr) {
        console.error('[POST /api/offers] patch update error:', patchErr.message);
      }
      // An offer for a lead the owner handed over: it is no longer "Yeni"
      if (patch.client_id) {
        await supabase.from('clients').update({ is_new_assignment: false })
          .eq('id', patch.client_id as string).eq('assigned_manager_id', user.id).eq('is_new_assignment', true);
      }

      // ── Non-critical work: activity log + hotel tracking + counter ─────────
      // Runs after the response is sent — doesn't block the client
      type HotelPayload = {
        catalogHotelId?: string; name?: string; city?: string; country?: string;
        stars?: number; mealType?: string; imageUrl?: string;
      };
      const hotelsSnapshot = body.hotels as HotelPayload[];
      const clientIdSnapshot = patch.client_id as string | undefined;
      after(async () => {
        // Log offer_sent activity for the client
        if (clientIdSnapshot) {
          const { error: actErr } = await supabase.from('client_activities').insert({
            client_id: clientIdSnapshot,
            type:      'offer_sent',
            payload:   { offer_id: offerId, destination: body.destination },
          });
          if (actErr) console.error('[POST /api/offers] activity insert error:', actErr.message);
        }

        // Hotel learning loop — run in parallel. The database keeps the photo
        // only on a hotel the agency added itself (private to it); shared
        // catalog hotels never get agency photos (V29).
        await Promise.all(hotelsSnapshot.map(h =>
          supabase.rpc('track_hotel_usage', {
            p_catalog_id: h.catalogHotelId ?? null,
            p_name:       h.name           ?? null,
            p_city:       h.city           ?? null,
            p_country:    h.country        ?? null,
            p_stars:      h.stars          ?? 5,
            p_meal:       h.mealType       ?? 'AI',
            p_agency_id:  user.id,
            p_photo_url:  h.imageUrl || null,
          }).then(({ error: e }) => {
            if (e) console.error('[POST /api/offers] track_hotel_usage error:', e.message);
          })
        ));

      });
    }

    return NextResponse.json({ id: offerId }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/offers]', err);
    return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
  }
}
