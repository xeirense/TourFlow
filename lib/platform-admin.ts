import { getAuth } from './auth';
import { supabase as adminClient } from './supabase';

/** The signed-in user if they are the TourFlow platform admin, else null. */
export async function getPlatformAdmin(): Promise<{ id: string; email: string | null } | null> {
  const { user } = await getAuth();
  if (!user) return null;
  const { data } = await adminClient.from('agency_profiles').select('is_admin').eq('id', user.id).maybeSingle<{ is_admin: boolean | null }>();
  return data?.is_admin ? user : null;
}
