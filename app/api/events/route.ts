import { NextRequest, NextResponse, after } from 'next/server';
import { supabase as adminClient } from '@/lib/supabase';
import { notify } from '@/lib/notify';
import { closeOfferReminders, esc, getUserEmail, validOfferId } from '@/lib/public-offer';

interface HotelLite { name?: string }

/** POST /api/events — events from the public offer page (no sign-in). */
export async function POST(request: NextRequest) {
  try {
    const { offerId, type, hotelName } = await request.json().catch(() => ({})) as {
      offerId?: unknown; type?: unknown; hotelName?: unknown;
    };
    if (!validOfferId(offerId) || (type !== 'view' && type !== 'whatsapp_click')) {
      return NextResponse.json({ error: 'offerId və type tələb olunur' }, { status: 400 });
    }

    if (type === 'view') {
      const { error } = await adminClient.rpc('increment_views', { offer_id: offerId });
      if (error) {
        console.error('[events/view]', error.message);
        return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
      }

      // HIGH on the first view; later views are NORMAL (rate-limited in notify)
      after(async () => {
        try {
          const { data: offer } = await adminClient
            .from('offers')
            .select('views_count, client_name, destination, agency_id')
            .eq('id', offerId)
            .maybeSingle();
          if (!offer?.agency_id) return;

          const isFirstView = offer.views_count === 1;
          const email = await getUserEmail(offer.agency_id);
          if (!email) return;

          await notify({
            to:      email,
            subject: isFirstView
              ? `TourFlow: ${offer.client_name} təklifinizə baxdı`
              : `TourFlow: ${offer.client_name} yenidən baxdı`,
            body: isFirstView
              ? `<p>Müştəri <strong>${esc(offer.client_name)}</strong> <em>${esc(offer.destination)}</em> üzrə
                 göndərdiyiniz təklifi <strong>ilk dəfə açdı</strong>.</p>
                 <p style="color:#64748b;font-size:13px">Cavabı TourFlow-da izləyin.</p>`
              : `<p>Müştəri <strong>${esc(offer.client_name)}</strong> <em>${esc(offer.destination)}</em> üzrə
                 təklifinizə <strong>yenidən baxdı</strong> (cəmi ${Number(offer.views_count) || 0} baxış).</p>`,
            managerId:    offer.agency_id,
            telegramText: isFirstView
              ? `👁 ${offer.client_name} təklifinizə ilk dəfə baxdı (${offer.destination})`
              : `👁 ${offer.client_name} yenidən baxdı — ${offer.views_count} baxış (${offer.destination})`,
            priority:  isFirstView ? 'HIGH' : 'NORMAL',
            offerId,
            notifKind: 'view',
          });
        } catch (err) {
          console.error('[events/view/notify]', err);
        }
      });
      return NextResponse.json({ ok: true });
    }

    // whatsapp_click: the customer picked a hotel. Only a hotel that is in the
    // offer is accepted, and the manager hears about each new choice once.
    const { data: offer } = await adminClient
      .from('offers')
      .select('client_name, destination, agency_id, hotels, selected_hotel')
      .eq('id', offerId)
      .maybeSingle();
    if (!offer) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });

    const names = ((offer.hotels ?? []) as HotelLite[]).map(h => (h.name ?? '').trim()).filter(Boolean);
    const picked = typeof hotelName === 'string' ? hotelName.trim() : '';
    const hotel = names.find(n => n === picked) ?? '';
    const changed = hotel !== '' && hotel !== (offer.selected_hotel ?? '');

    if (hotel) {
      const { error } = await adminClient.rpc('select_offer_hotel', { p_offer_id: offerId, p_hotel_name: hotel });
      if (error) console.error('[events/whatsapp_click]', error.message);
    }

    after(async () => {
      await closeOfferReminders(offerId);
      if (!changed || !offer.agency_id) return;
      try {
        const email = await getUserEmail(offer.agency_id);
        if (!email) return;
        await notify({
          to:      email,
          subject: `TourFlow: ${offer.client_name} otel seçdi`,
          body: `
            <p>Müştəri <strong>${esc(offer.client_name)}</strong> <em>${esc(offer.destination)}</em> üzrə
            <strong>${esc(hotel)}</strong> otelini seçib WhatsApp-a keçdi.</p>
            <p style="font-size:16px;font-weight:600;color:#0B0F17;margin:12px 0">
              Mümkün qədər tez əlaqə saxlayın.
            </p>
          `,
          managerId:    offer.agency_id,
          telegramText: `✅ ${offer.client_name} otel seçdi: ${hotel} (${offer.destination}). Tez əlaqə saxlayın.`,
          priority:     'HIGH',
          offerId,
          notifKind:    'hotel_selected',
        });
      } catch (err) {
        console.error('[events/whatsapp_click/notify]', err);
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/events]', err);
    return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
  }
}
