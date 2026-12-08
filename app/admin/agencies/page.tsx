import { redirect } from 'next/navigation';

// The agencies list now lives on the platform dashboard
export default function AdminAgenciesPage() {
  redirect('/admin');
}
