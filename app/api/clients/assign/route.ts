import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { notifyAssignment } from '@/lib/assign';

// ── POST /api/clients/assign — the owner adds a lead and names its manager ───
// One card per phone: if the number is already in the base nothing new is
// created; 409 returns the existing card (name, responsible manager) so the
// owner can open it or hand it to the chosen manager instead.
export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });

    const { fullName, phone, interest, source, managerId, note } = (await request.json()) as {
      fullName?: string; phone?: string; interest?: string; source?: string; managerId?: string; note?: string;
    };
    if (!fullName?.trim()) return NextResponse.json({ error: 'Müştərinin adını yazın' }, { status: 400 });
    if (!phone?.trim())    return NextResponse.json({ error: 'Telefon nömrəsini yazın' }, { status: 400 });
    if (!managerId)        return NextResponse.json({ error: 'Məsul meneceri seçin' }, { status: 400 });

    const { data, error } = await supabase.rpc('assign_new_client', {
      p_full_name: fullName.trim(),
      p_phone:     phone.trim(),
      p_interest:  interest?.trim() || null,
      p_source:    source || null,
      p_manager:   managerId,
      p_note:      note?.trim() || null,
    });
    if (error) {
      if (/owner only/.test(error.message))      return NextResponse.json({ error: 'Müştərini yalnız rəhbər təyin edə bilər' }, { status: 403 });
      if (/phone required/.test(error.message))  return NextResponse.json({ error: 'Telefon nömrəsi düzgün deyil' }, { status: 400 });
      if (/not in this agency/.test(error.message)) return NextResponse.json({ error: 'Bu menecer komandanızda deyil' }, { status: 400 });
      throw error;
    }

    const saved = data as { id: string; full_name: string; existed: boolean; assigned_to?: string | null; assigned_name?: string | null };
    if (saved.existed) {
      return NextResponse.json(
        { error: 'duplicate_phone', existingId: saved.id, existingName: saved.full_name,
          assignedTo: saved.assigned_to ?? null, assignedName: saved.assigned_name ?? null },
        { status: 409 },
      );
    }

    // History entry always; e-mail/Telegram only when it goes to someone else
    await notifyAssignment(supabase, { clientId: saved.id, managerId, assignedBy: user.id });
    return NextResponse.json({ id: saved.id }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/clients/assign]', err);
    return NextResponse.json({ error: 'Serverdə xəta' }, { status: 500 });
  }
}
