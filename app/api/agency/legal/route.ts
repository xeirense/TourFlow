import { NextRequest, NextResponse } from 'next/server';
import { getAuth } from '@/lib/auth';
import { supabase as adminClient } from '@/lib/supabase';
import { agencyOwnerOf, loadLegal, DEFAULT_CONTRACT_TEMPLATE } from '@/lib/documents';

const FIELDS = ['legal_name', 'voen', 'address', 'license_no', 'bank_details', 'director_name', 'phone', 'email', 'stamp_url', 'contract_template'] as const;
const MAX: Record<string, number> = { contract_template: 20000, bank_details: 600, address: 400 };

/** GET — the agency's legal details (owner and team members). */
export async function GET() {
  const { user } = await getAuth();
  if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });
  const ownerId = await agencyOwnerOf(user.id);
  const legal = await loadLegal(ownerId);
  return NextResponse.json({ legal, isOwner: ownerId === user.id, defaultTemplate: DEFAULT_CONTRACT_TEMPLATE });
}

/** PUT — owner only. */
export async function PUT(request: NextRequest) {
  const { user } = await getAuth();
  if (!user) return NextResponse.json({ error: 'İcazə yoxdur' }, { status: 401 });
  if ((await agencyOwnerOf(user.id)) !== user.id) {
    return NextResponse.json({ error: 'Sənəd məlumatlarını yalnız agentlik rəhbəri dəyişə bilər' }, { status: 403 });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const row: Record<string, string | null> = {};
  for (const k of FIELDS) {
    const v = typeof body[k] === 'string' ? (body[k] as string).trim() : '';
    if (v.length > (MAX[k] ?? 200)) return NextResponse.json({ error: 'Mətn çox uzundur' }, { status: 400 });
    row[k] = v || null;
  }
  if (row.stamp_url && !/^https:\/\//.test(row.stamp_url)) row.stamp_url = null;
  const { error } = await adminClient.from('agency_legal').upsert({ owner_id: user.id, ...row, updated_at: new Date().toISOString() });
  if (error) {
    console.error('[PUT /api/agency/legal]', error.message);
    return NextResponse.json({ error: 'Saxlanmadı' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
