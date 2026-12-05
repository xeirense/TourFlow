import { supabase as adminClient } from './supabase';

export { validOfferId, esc } from './safe-text';
import { validOfferId } from './safe-text';

export async function getUserEmail(userId: string): Promise<string | null> {
  try {
    const { data } = await adminClient.auth.admin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch {
    return null;
  }
}

/** Close the open reminders of one offer (their kind ends with ":<offerId>"). */
export async function closeOfferReminders(offerId: string): Promise<void> {
  if (!validOfferId(offerId)) return; // never run a LIKE with wildcards from the request
  const { error } = await adminClient
    .from('reminders')
    .update({ done_at: new Date().toISOString() })
    .like('kind', `%:${offerId}`)
    .is('done_at', null);
  if (error) console.error('[closeOfferReminders]', error.message);
}
