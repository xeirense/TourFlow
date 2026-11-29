'use client';

import { useRouter } from 'next/navigation';
import Icon from '@/app/components/Icon';

/** Locks the owner panel in this browser right away (clears the PIN unlock). */
export default function LockButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await fetch('/api/owner-pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'lock' }) });
        router.refresh();
      }}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white border border-white/20 hover:border-white/40 rounded-lg px-2.5 h-8 transition-colors"
    >
      <Icon name="lock" className="w-3.5 h-3.5" />
      Paneli kilidlə
    </button>
  );
}
