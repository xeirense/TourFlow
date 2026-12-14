// ─── Email notification via Resend REST API ───────────────────────────────────
// No package needed — uses native fetch.
// Set RESEND_API_KEY in .env.local / Vercel env vars.
// Mail goes out from thetourflow.com, the domain verified in Resend (DNS on
// Cloudflare). RESEND_FROM_EMAIL is only honoured when it is on that domain:
// any other sender (Gmail, onboarding@resend.dev) would be refused or only
// reach the Resend account owner.

const SENDING_DOMAIN = 'thetourflow.com';
const DEFAULT_FROM = `TourFlow <noreply@${SENDING_DOMAIN}>`;

export function pickSender(configured: string | undefined): string {
  const value = configured?.trim();
  if (!value) return DEFAULT_FROM;
  const address = (value.match(/<([^>]+)>/)?.[1] ?? value).trim().toLowerCase();
  return address.endsWith(`@${SENDING_DOMAIN}`) ? value : DEFAULT_FROM;
}

const FROM = pickSender(process.env.RESEND_FROM_EMAIL);

function wrapHtml(body: string): string {
  return `<!DOCTYPE html>
<html lang="az">
<body style="margin:0;padding:20px;background:#f1f5f9;font-family:sans-serif">
  <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.08)">
    <div style="background:#0F172A;padding:20px 24px;display:flex;align-items:center;gap:10px">
      <span style="font-size:22px">✈️</span>
      <span style="color:#fff;font-size:18px;font-weight:700">TourFlow</span>
    </div>
    <div style="padding:24px;color:#1e293b;font-size:15px;line-height:1.6">
      ${body}
    </div>
    <div style="background:#f8fafc;padding:14px 24px;border-top:1px solid #e2e8f0">
      <p style="margin:0;color:#94a3b8;font-size:12px">TourFlow — Peşəkar Tur Təklif Sistemi</p>
    </div>
  </div>
</body>
</html>`;
}

export type SendResult = { ok: true; id?: string } | { ok: false; error: string };

/**
 * Sends one e-mail through Resend. Never throws, but never pretends either:
 * the result says whether Resend accepted it, and every failure is logged
 * (missing key, unverified sender domain, invalid address, rate limit…).
 * The sender is always on the verified thetourflow.com domain (see pickSender).
 */
export async function sendNotification({
  to,
  subject,
  body,
}: {
  to: string;
  subject: string;
  /** Raw inner HTML (will be wrapped in branded template) */
  body: string;
}): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('[email] RESEND_API_KEY is not set — e-mail not sent:', subject);
    return { ok: false, error: 'RESEND_API_KEY is not set' };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM,
        to,
        subject,
        html: wrapHtml(body),
      }),
    });
    const data = await res.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      const error = `${res.status} ${data.name ?? ''} ${data.message ?? ''}`.trim();
      console.error('[email] Resend refused:', error, '| from:', FROM, '| subject:', subject);
      return { ok: false, error };
    }
    return { ok: true, id: data.id };
  } catch (err) {
    console.error('[email] sendNotification failed:', err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
