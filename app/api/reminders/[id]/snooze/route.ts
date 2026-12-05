import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';

/**
 * PATCH /api/reminders/[id]/snooze
 * Sets due_at to tomorrow at 10:00 Baku time (UTC+4 → 06:00 UTC).
 */
export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    // Tomorrow (by the Baku calendar) at 10:00 Baku time = 06:00 UTC
    const bakuNow  = new Date(Date.now() + 4 * 3600_000);
    const tomorrow = new Date(Date.UTC(bakuNow.getUTCFullYear(), bakuNow.getUTCMonth(), bakuNow.getUTCDate() + 1, 6, 0, 0));

    const { data: moved, error } = await supabase
      .from('reminders')
      .update({ due_at: tomorrow.toISOString(), notified_at: null }) // notify again when it is due
      .eq('id', id)
      .eq('manager_id', user.id) // only own reminders
      .select('id');

    if (error) throw error;
    if (!moved?.length) return NextResponse.json({ error: 'Xatırlatma tapılmadı' }, { status: 404 });

    return NextResponse.json({ ok: true, dueAt: tomorrow.toISOString() });
  } catch (err) {
    console.error('[PATCH /api/reminders/[id]/snooze]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
