import type { Metadata } from 'next';
import { requireOwner } from '@/lib/role';

export const metadata: Metadata = { title: 'Analitika' };

// Owner-only page: managers are sent back to their offers.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireOwner();
  return children;
}
