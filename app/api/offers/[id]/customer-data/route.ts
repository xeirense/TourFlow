import { NextRequest, NextResponse } from 'next/server';
import { supabase as adminClient } from '@/lib/supabase';
import { agencyHasFeature } from '@/lib/plan-server';
import { validOfferId } from '@/lib/public-offer';

/**
 * POST /api/offers/[id]/customer-data
 * Public endpoint — no auth required (customers are not logged in).
 * Saves customer favorites (array of hotel names) and note to the offer.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!validOfferId(id)) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });
    const { favorites, note } = await request.json().catch(() => ({})) as { favorites?: unknown; note?: unknown };

    // Favourites + note are a Growth+ feature of the agency that sent the offer
    const { data: offer } = await adminClient.from('offers').select('agency_id, hotels').eq('id', id).maybeSingle();
    if (!offer) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });
    if (typeof note === 'string' && note.length > 1000) {
      return NextResponse.json({ error: 'Qeyd 1000 simvoldan uzun ola bilməz' }, { status: 400 });
    }
    // Only hotels that are in this offer can be favourites
    const names = new Set(((offer.hotels ?? []) as { name?: string }[]).map(h => (h.name ?? '').trim()).filter(Boolean));
    const favs = Array.isArray(favorites)
      ? [...new Set(favorites.filter((f): f is string => typeof f === 'string').map(f => f.trim()).filter(f => names.has(f)))]
      : null;
    if (!(await agencyHasFeature(offer.agency_id, 'customerFavorites'))) {
      return NextResponse.json({ error: 'Bu funksiya aktiv deyil' }, { status: 403 });
    }

    // Customers are anonymous: the functions run with the service key on the server
    const supabase = adminClient;

    // Save favorites via SECURITY DEFINER function (bypasses RLS)
    if (favs) {
      const { error: favError } = await supabase.rpc('set_customer_favorites', {
        p_offer_id:  id,
        p_favorites: favs,
      });
      if (favError) {
        console.error('[customer-data] favorites:', favError.message);
        return NextResponse.json({ error: 'Saxlanmadı' }, { status: 500 });
      }
    }

    // Save note via SECURITY DEFINER function
    if (typeof note === 'string') {
      const { error: noteError } = await supabase.rpc('set_customer_note', {
        p_offer_id: id,
        p_note:     note.trim() || null,
      });
      if (noteError) {
        console.error('[customer-data] note:', noteError.message);
        return NextResponse.json({ error: 'Saxlanmadı' }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
