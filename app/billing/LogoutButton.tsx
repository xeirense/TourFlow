'use client';

import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';

export default function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn btn-md btn-ghost w-full"
      onClick={async () => { await createSupabaseBrowserClient().auth.signOut(); router.push('/'); router.refresh(); }}
    >
      Çıxış
    </button>
  );
}
