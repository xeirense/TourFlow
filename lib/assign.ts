import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as adminClient } from './supabase';
import { notify } from './notify';
import { formatPhone } from './phone';
import { profileNames } from './role';
import { siteUrl as siteUrlOf } from '@/lib/site';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/**
 * After the owner hands a client to a manager: write it into the client's
 * history and tell the manager (email, and Telegram when linked).
 * Never throws — the assignment itself has already been saved.
 */
export async function notifyAssignment(
  supabase: SupabaseClient,
  { clientId, managerId, assignedBy }: { clientId: string; managerId: string; assignedBy: string },
): Promise<void> {
  try {
    const [{ data: client }, { data: member }, { data: ownerProfile }, { data: managerUser }] = await Promise.all([
      adminClient.from('clients').select('full_name, interest, phone').eq('id', clientId).maybeSingle<{ full_name: string; interest: string | null; phone: string }>(),
      adminClient.from('agency_members').select('display_name, invited_email').eq('owner_id', assignedBy).eq('member_user_id', managerId).maybeSingle<{ display_name: string | null; invited_email: string }>(),
      adminClient.from('agency_profiles').select('manager_name').eq('id', assignedBy).maybeSingle<{ manager_name: string | null }>(),
      adminClient.auth.admin.getUserById(managerId),
    ]);
    if (!client) return;

    const self        = managerId === assignedBy;
    const managerName = self
      ? (ownerProfile?.manager_name?.trim() || 'Rəhbər')
      : ((await profileNames([managerId]))[managerId] || member?.display_name?.trim() || member?.invited_email || 'Menecer');
    await supabase.from('client_activities').insert({
      client_id: clientId,
      type:      'assigned',
      payload:   {
        manager_id:   managerId,
        manager_name: managerName,
        by_name:      ownerProfile?.manager_name?.trim() || 'Rəhbər',
        interest:     client.interest ?? null,
        text:         self ? 'Rəhbər müştərini öz üzərinə götürdü' : `Rəhbər müştərini ${managerName} menecerinə təyin etdi`,
      },
    });
    if (self) return; // the owner doesn't notify themselves

    const email = managerUser?.user?.email ?? member?.invited_email ?? null;
    if (!email) return;
    const phone = formatPhone(client.phone);
    const what  = `${phone ? ` (${phone})` : ''}${client.interest ? ` — ${client.interest}` : ''}`;
    const site  = siteUrlOf();
    await notify({
      to:        email,
      subject:   `Yeni müştəri təyin olundu: ${client.full_name}${what}`,
      body: `
        <p>Sizə yeni müştəri təyin olundu: <strong>${esc(client.full_name)}</strong>${phone ? ` (${esc(phone)})` : ''}${client.interest ? ` — <em>${esc(client.interest)}</em>` : ''}.</p>
        <p style="color:#64748b;font-size:13px">Müştəri kartı TourFlow-da “Müştərilərim” bölməsindədir.${site ? ` <a href="${site}/dashboard/clients/${clientId}">Kartı açın</a>.` : ''}</p>
      `,
      managerId,
      telegramText: `Yeni müştəri təyin olundu: ${client.full_name}${what}`,
      priority:     'HIGH',
      notifKind:    'assigned',
    });
  } catch (err) {
    console.error('[notifyAssignment]', err);
  }
}
