import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { supabase as adminClient } from './supabase';
import { getAuth } from './auth';
import { agencyHasFeature } from './plan-server';

/**
 * 4-digit PIN for the owner panel.
 *
 * - The hash lives in `owner_pins`, readable only with the service key (v17).
 * - A correct PIN sets an httpOnly cookie signed with a server secret, valid
 *   for UNLOCK_HOURS and tied to the owner id and the PIN version, so changing
 *   the PIN signs every other browser out of the panel.
 * - 5 wrong PINs lock entry for 15 minutes.
 */

export const UNLOCK_COOKIE = 'tf_owner_unlock';
const UNLOCK_HOURS  = 8;
const MAX_FAILED    = 5;
const LOCK_MINUTES  = 15;

function secret(): string {
  const s = process.env.OWNER_PIN_SECRET || process.env.SUPABASE_SERVICE_KEY;
  if (!s) throw new Error('OWNER_PIN_SECRET or SUPABASE_SERVICE_KEY must be set');
  return s;
}

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

function pinMatches(pin: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual   = scryptSync(pin, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('hex');
}

export interface PinRow {
  pin_hash:     string;
  failed:       number;
  locked_until: string | null;
  version:      number;
}

export async function getPinRow(ownerId: string): Promise<PinRow | null> {
  const { data } = await adminClient
    .from('owner_pins')
    .select('pin_hash, failed, locked_until, version')
    .eq('owner_id', ownerId)
    .maybeSingle<PinRow>();
  return data ?? null;
}

export function makeUnlockCookie(ownerId: string, version: number) {
  const exp     = Date.now() + UNLOCK_HOURS * 3600_000;
  const payload = `${ownerId}.${version}.${exp}`;
  return {
    name:  UNLOCK_COOKIE,
    value: `${payload}.${sign(payload)}`,
    options: {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'strict' as const,
      path:     '/',
      maxAge:   UNLOCK_HOURS * 3600,
    },
  };
}

/** True when this browser holds a valid, unexpired unlock for the owner's current PIN. */
export async function isUnlocked(ownerId: string, row: PinRow | null): Promise<boolean> {
  if (!row) return false;
  const raw = (await cookies()).get(UNLOCK_COOKIE)?.value;
  if (!raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 4) return false;
  const [uid, ver, exp, sig] = parts;
  const payload  = `${uid}.${ver}.${exp}`;
  const expected = Buffer.from(sign(payload), 'hex');
  const given    = Buffer.from(sig, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  return uid === ownerId && Number(ver) === row.version && Number(exp) > Date.now();
}

/**
 * The signed-in user, if they are an agency owner whose plan includes the
 * owner panel. Managers (active team members) and other plans get null.
 */
export async function getPanelOwner(): Promise<{ id: string; email: string | null } | null> {
  const { supabase, user } = await getAuth();
  if (!user) return null;
  const { data: membership } = await supabase
    .from('agency_members')
    .select('id')
    .eq('member_user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (membership) return null;
  if (!(await agencyHasFeature(user.id, 'adminPanel'))) return null;
  return { id: user.id, email: user.email ?? null };
}

/** Check a PIN, counting failures and locking after too many. */
export async function verifyPin(ownerId: string, pin: string, row: PinRow):
  Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    const mins = Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 60_000);
    return { ok: false, status: 429, error: `Çox səhv cəhd. ${mins} dəqiqə sonra yenidən yoxlayın.` };
  }
  if (pinMatches(pin, row.pin_hash)) {
    if (row.failed > 0 || row.locked_until) {
      await adminClient.from('owner_pins').update({ failed: 0, locked_until: null }).eq('owner_id', ownerId);
    }
    return { ok: true };
  }
  const failed = row.failed + 1;
  const lock   = failed >= MAX_FAILED;
  await adminClient.from('owner_pins').update({
    failed:       lock ? 0 : failed,
    locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null,
  }).eq('owner_id', ownerId);
  return lock
    ? { ok: false, status: 429, error: `PIN ${MAX_FAILED} dəfə səhv yazıldı. Giriş ${LOCK_MINUTES} dəqiqəlik bağlandı.` }
    : { ok: false, status: 401, error: `PIN səhvdir. ${MAX_FAILED - failed} cəhd qaldı.` };
}
