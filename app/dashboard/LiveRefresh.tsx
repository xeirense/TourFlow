'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';

/**
 * Keeps a manager's page current: when the owner assigns a client (or a
 * reminder is added), the page re-renders from the server.
 *
 *  1. Supabase Realtime on the manager's own clients and reminders — instant
 *     (RLS lets each manager hear only about rows they can read).
 *  2. Fallback that needs nothing from the database: refresh when the tab
 *     becomes visible again, and every 20 s while it is open.
 */
export default function LiveRefresh({ userId }: { userId: string }) {
  const router = useRouter();
  const last   = useRef(Date.now());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) return;                       // several events at once → one refresh
      timer = setTimeout(() => { timer = null; last.current = Date.now(); router.refresh(); }, 300);
    };

    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`manager-live-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients',   filter: `assigned_manager_id=eq.${userId}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reminders', filter: `manager_id=eq.${userId}` }, refresh)
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last.current > 5_000) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - last.current >= 20_000) refresh();
    }, 5_000);

    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      supabase.removeChannel(channel);
    };
  }, [router, userId]);

  return null;
}
