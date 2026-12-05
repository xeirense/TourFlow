/**
 * TourFlow notification helper.
 * Sends email via Resend + optionally Telegram to manager's linked chat.
 *
 * Priority levels:
 *   HIGH   — send immediately regardless of quiet hours
 *   NORMAL — rate-limited (max 1 per offer per 3h), skipped during quiet hours
 *   LOW    — skipped during quiet hours (digest only)
 */
import { sendNotification } from './email';
import { sendTelegramMessage } from './telegram';
import { createClient } from '@supabase/supabase-js';

export type NotifyPriority = 'HIGH' | 'NORMAL' | 'LOW';

export interface NotifyParams {
  to: string;            // recipient email address
  subject: string;
  body: string;          // HTML fragment for email (wrapped in branded template)
  managerId?: string;    // if provided, also sends Telegram to their linked chat
  telegramText?: string; // plain text for Telegram (defaults to subject if omitted)
  priority?: NotifyPriority; // default: 'NORMAL'
  offerId?: string;      // used for NORMAL rate-limiting (1 per offer per 3h)
  notifKind?: string;    // kind key stored in notification_log (e.g. 'view', 'response')
}

/** Returns current hour (0-23) in Baku time (UTC+4). */
function bakuHour(): number {
  return new Date(Date.now() + 4 * 60 * 60 * 1000).getUTCHours();
}

/** Returns true if current Baku time is within the given quiet window. */
function isQuietHour(quietStart: number, quietEnd: number): boolean {
  const h = bakuHour();
  if (quietStart > quietEnd) {
    // wraps midnight: e.g. 22-09 → quiet when h >= 22 OR h < 9
    return h >= quietStart || h < quietEnd;
  }
  return h >= quietStart && h < quietEnd;
}

/** Fire-and-forget notification — does not throw. */
export async function notify(params: NotifyParams): Promise<void> {
  const priority = params.priority ?? 'NORMAL';

  // NORMAL with an offer: at most one notification (e-mail and Telegram) per
  // (manager, offer, kind) every 3 hours — repeat views must not spam
  if (priority === 'NORMAL' && params.managerId && params.offerId && params.notifKind) {
    if (!(await claimRateSlot(params.managerId, params.offerId, params.notifKind))) return;
  }

  // 1. Email
  const mail = await sendNotification({ to: params.to, subject: params.subject, body: params.body });
  if (!mail.ok) console.error('[notify] e-mail not delivered to', params.to, '—', mail.error);

  // 2. Telegram (optional — only when managerId is provided)
  if (!params.managerId) return;

  try {
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!,
      { auth: { persistSession: false } },
    );

    // Load manager profile: telegram_chat_id + notification_settings
    const { data: profile } = await db
      .from('agency_profiles')
      .select('telegram_chat_id, notification_settings')
      .eq('id', params.managerId)
      .maybeSingle();

    if (!profile?.telegram_chat_id) return;

    const settings = (profile.notification_settings ?? {}) as {
      quietStart?: number;
      quietEnd?: number;
      highEnabled?: boolean;
      normalEnabled?: boolean;
      lowEnabled?: boolean;
    };

    const quietStart = settings.quietStart ?? 22;
    const quietEnd   = settings.quietEnd   ?? 9;
    const quiet      = isQuietHour(quietStart, quietEnd);

    // Respect per-priority toggles
    if (priority === 'HIGH'   && settings.highEnabled   === false) return;
    if (priority === 'NORMAL' && settings.normalEnabled === false) return;
    if (priority === 'LOW'    && settings.lowEnabled    === false) return;

    // HIGH bypasses quiet hours; NORMAL and LOW are silenced
    if (priority !== 'HIGH' && quiet) return;

    await sendTelegramMessage(
      profile.telegram_chat_id,
      params.telegramText ?? params.subject,
    );
  } catch (err) {
    console.error('[notify/telegram]', err);
  }
}

/**
 * True when this (manager, offer, kind) may be notified now, and records it.
 * notification_log has a unique index on (manager_id, COALESCE(offer_id,''), kind),
 * so the row is updated in place; an upsert with onConflict can't target an
 * expression index, which is why the old code never logged anything.
 */
async function claimRateSlot(managerId: string, offerId: string, kind: string): Promise<boolean> {
  try {
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!,
      { auth: { persistSession: false } },
    );
    const now = new Date();
    const cutoff = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString();
    // Take the slot only if the last send is older than 3 hours
    const { data: updated, error: upErr } = await db
      .from('notification_log')
      .update({ sent_at: now.toISOString() })
      .eq('manager_id', managerId).eq('offer_id', offerId).eq('kind', kind)
      .lt('sent_at', cutoff)
      .select('id');
    if (upErr) { console.error('[notify/rate]', upErr.message); return true; }
    if (updated?.length) return true;
    // No old row: first notification for this offer+kind, or one was sent recently
    const { error: insErr } = await db
      .from('notification_log')
      .insert({ manager_id: managerId, offer_id: offerId, kind, sent_at: now.toISOString(), pending_count: 0 });
    if (!insErr) return true;
    if (insErr.code === '23505') return false; // a recent row exists → within 3 hours
    console.error('[notify/rate]', insErr.message);
    return true;
  } catch (err) {
    console.error('[notify/rate]', err);
    return true;
  }
}
