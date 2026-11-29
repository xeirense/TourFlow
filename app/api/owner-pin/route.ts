import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabase as adminClient } from '@/lib/supabase';
import {
  UNLOCK_COOKIE, getPanelOwner, getPinRow, hashPin, isValidPin, makeUnlockCookie, verifyPin,
} from '@/lib/owner-pin';

/**
 * POST /api/owner-pin  { action, pin?, newPin?, password? }
 *   set     — first PIN (only when none exists)
 *   unlock  — check PIN, set the unlock cookie
 *   change  — current PIN + new PIN
 *   reset   — forgot PIN: account password removes the PIN (a new one is set on next entry)
 *   lock    — clear the unlock cookie
 * Only agency owners whose plan includes the owner panel; managers get 403.
 */
/** GET /api/owner-pin → { available, hasPin } for the Settings page. */
export async function GET() {
  const owner = await getPanelOwner();
  if (!owner) return NextResponse.json({ available: false, hasPin: false });
  return NextResponse.json({ available: true, hasPin: !!(await getPinRow(owner.id)) });
}

export async function POST(request: NextRequest) {
  const owner = await getPanelOwner();
  if (!owner) return NextResponse.json({ error: 'Rəhbər paneli yalnız agentlik rəhbəri üçündür' }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const { action, pin, newPin, password } = body as Record<string, unknown>;
  const row = await getPinRow(owner.id);

  if (action === 'lock') {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(UNLOCK_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
  }

  if (action === 'set') {
    if (row) return NextResponse.json({ error: 'PIN artıq təyin olunub' }, { status: 409 });
    if (!isValidPin(pin)) return NextResponse.json({ error: 'PIN 4 rəqəm olmalıdır' }, { status: 400 });
    const { error } = await adminClient.from('owner_pins').insert({ owner_id: owner.id, pin_hash: hashPin(pin) });
    if (error) { console.error('[owner-pin set]', error.message); return NextResponse.json({ error: 'PIN saxlanmadı' }, { status: 500 }); }
    const c = makeUnlockCookie(owner.id, 1);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(c.name, c.value, c.options);
    return res;
  }

  if (action === 'unlock') {
    if (!row) return NextResponse.json({ error: 'Əvvəlcə PIN təyin edin' }, { status: 409 });
    if (!isValidPin(pin)) return NextResponse.json({ error: 'PIN 4 rəqəm olmalıdır' }, { status: 400 });
    const v = await verifyPin(owner.id, pin, row);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: v.status });
    const c = makeUnlockCookie(owner.id, row.version);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(c.name, c.value, c.options);
    return res;
  }

  if (action === 'change') {
    if (!row) return NextResponse.json({ error: 'PIN hələ təyin olunmayıb' }, { status: 409 });
    if (!isValidPin(pin) || !isValidPin(newPin)) return NextResponse.json({ error: 'PIN 4 rəqəm olmalıdır' }, { status: 400 });
    const v = await verifyPin(owner.id, pin, row);
    if (!v.ok) return NextResponse.json({ error: v.error.replace('PIN səhvdir', 'Hazırkı PIN səhvdir') }, { status: v.status });
    const version = row.version + 1;
    const { error } = await adminClient.from('owner_pins')
      .update({ pin_hash: hashPin(newPin), version, failed: 0, locked_until: null, updated_at: new Date().toISOString() })
      .eq('owner_id', owner.id);
    if (error) { console.error('[owner-pin change]', error.message); return NextResponse.json({ error: 'PIN dəyişmədi' }, { status: 500 }); }
    const c = makeUnlockCookie(owner.id, version);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(c.name, c.value, c.options);
    return res;
  }

  if (action === 'reset') {
    if (typeof password !== 'string' || !password || !owner.email) {
      return NextResponse.json({ error: 'Hesab şifrəsini yazın' }, { status: 400 });
    }
    // Check the account password with a throw-away client (no cookies touched)
    const check = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await check.auth.signInWithPassword({ email: owner.email, password });
    if (error || data.user?.id !== owner.id) {
      return NextResponse.json({ error: 'Hesab şifrəsi səhvdir' }, { status: 401 });
    }
    await adminClient.from('owner_pins').delete().eq('owner_id', owner.id);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(UNLOCK_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
  }

  return NextResponse.json({ error: 'Naməlum əməliyyat' }, { status: 400 });
}
