import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Short-lived public links for a generated document, so a manager can send the
 * PDF to the client on WhatsApp. Token = <docId>.<expiresAtMs>.<hmac>; nothing
 * is stored, and a tampered or expired token is rejected.
 */
const SHARE_DAYS = 7;

function secret(): string {
  const s = process.env.DOC_SHARE_SECRET || process.env.SUPABASE_SERVICE_KEY;
  if (!s) throw new Error('DOC_SHARE_SECRET or SUPABASE_SERVICE_KEY must be set');
  return s;
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(`doc:${payload}`).digest('base64url');
}

export function makeShareToken(docId: string, now = Date.now()): { token: string; expiresAt: Date } {
  const exp = now + SHARE_DAYS * 86_400_000;
  const payload = `${docId}.${exp}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt: new Date(exp) };
}

/** The document id, or null when the token is malformed, forged or expired. */
export function readShareToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [docId, exp, sig] = parts;
  if (!/^[a-f0-9]{8,32}$/.test(docId) || !/^\d+$/.test(exp)) return null;
  const expected = Buffer.from(sign(`${docId}.${exp}`));
  const given    = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (Number(exp) < Date.now()) return null;
  return docId;
}
