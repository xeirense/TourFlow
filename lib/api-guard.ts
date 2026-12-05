import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from './supabase-server';
import { resolveAgency } from './plan-server';

type Supa = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type OwnerGuard =
  | { ok: true; supabase: Supa; userId: string; email: string | null }
  | { ok: false; response: NextResponse };

/**
 * API guard for owner-only actions (team, reassignment, plan, legal details).
 * A manager is an active row in agency_members; they get 403 even though RLS
 * would let them write rows under their own id. Fails closed: if the team
 * can't be read the request is refused (503), never treated as the owner's.
 */
export async function requireOwnerApi(): Promise<OwnerGuard> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, response: NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 }) };
  try {
    const { isOwner } = await resolveAgency(user.id);
    if (!isOwner) {
      return { ok: false, response: NextResponse.json({ error: 'Bu əməliyyat yalnız rəhbər üçündür' }, { status: 403 }) };
    }
  } catch (err) {
    console.error('[requireOwnerApi]', err);
    return { ok: false, response: NextResponse.json({ error: 'Rolu yoxlamaq olmadı. Bir az sonra yenidən cəhd edin.' }, { status: 503 }) };
  }
  return { ok: true, supabase, userId: user.id, email: user.email ?? null };
}
