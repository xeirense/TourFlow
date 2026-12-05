import { NextRequest, NextResponse, after } from 'next/server';
import { supabase as adminClient } from '@/lib/supabase';
import { notify } from '@/lib/notify';
import { closeOfferReminders, esc, getUserEmail, validOfferId } from '@/lib/public-offer';

const VALID_RESPONSES = ['interested', 'not_interested', 'price_high'] as const;
type ValidResponse = typeof VALID_RESPONSES[number];

const RESPONSE_LABELS: Record<ValidResponse, string> = {
  interested:     '✅ Maraqlanıram',
  not_interested: '❌ Maraqlanmıram',
  price_high:     '💬 Qiymət yüksəkdir',
};

/** POST — the customer's answer on the public offer page (no sign-in). */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!validOfferId(id)) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });
    const { response } = await request.json().catch(() => ({})) as { response?: string };
    if (!VALID_RESPONSES.includes(response as ValidResponse)) {
      return NextResponse.json({ error: 'Yanlış cavab növü' }, { status: 400 });
    }
    const answer = response as ValidResponse;

    const { data: offer, error: readErr } = await adminClient
      .from('offers')
      .select('id, client_name, destination, agency_id, customer_response')
      .eq('id', id)
      .maybeSingle();
    if (readErr) {
      console.error('[POST /api/offers/[id]/response] read', readErr.message);
      return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
    }
    if (!offer) return NextResponse.json({ error: 'Təklif tapılmadı' }, { status: 404 });

    // Same answer again (double tap, reload): nothing to save or announce
    if (offer.customer_response === answer) return NextResponse.json({ ok: true });

    const { error } = await adminClient.rpc('set_customer_response', { p_offer_id: id, p_response: answer });
    if (error) {
      console.error('[POST /api/offers/[id]/response]', error.message);
      return NextResponse.json({ error: 'Cavab saxlanmadı' }, { status: 500 });
    }

    // after(): runs once the answer is sent, and Vercel keeps the function alive for it
    after(async () => {
      await closeOfferReminders(id);
      if (!offer.agency_id) return;
      const to = await getUserEmail(offer.agency_id);
      if (!to) { console.error('[response/notify] no e-mail for', offer.agency_id); return; }
      try {
        await notify({
          to,
          subject: `TourFlow: ${offer.client_name} cavab verdi`,
          body: `
            <p>Müştəri <strong>${esc(offer.client_name)}</strong> <em>${esc(offer.destination)}</em> üzrə
            təklifinizə cavab verdi:</p>
            <p style="font-size:20px;font-weight:700;margin:16px 0">${RESPONSE_LABELS[answer]}</p>
            <p style="color:#64748b;font-size:13px">Ətraflı məlumat TourFlow-da.</p>
          `,
          managerId:    offer.agency_id,
          telegramText: `${RESPONSE_LABELS[answer]} — ${offer.client_name} cavab verdi (${offer.destination})`,
          priority:     'HIGH',
          offerId:      id,
          notifKind:    'response',
        });
      } catch (err) {
        console.error('[response/notify]', err);
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/offers/[id]/response]', err);
    return NextResponse.json({ error: 'Serverdə xəta baş verdi' }, { status: 500 });
  }
}
