import { LayoutDashboard } from 'lucide-react';
import type { Metadata } from 'next';
import { AdminPage } from '@/components/admin/page';
import { EmptyState } from '@/components/admin/states';
import { getStaffMe } from '@/lib/admin/me';

export const metadata: Metadata = { title: 'Dashboard' };

/** a-dashboard is built with module ④ (placement ops) once its numbers exist. */
export default async function DashboardPage() {
  const me = await getStaffMe();
  const name = 'error' in me ? '' : me.fullName.split(' ')[0];
  const today = new Intl.DateTimeFormat('en-PK', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  }).format(new Date());
  return (
    <AdminPage title={`Assalam-o-alaikum${name ? `, ${name}` : ''}`} crumb={today}>
      <EmptyState
        icon={LayoutDashboard}
        title="Dashboard jald aa raha hai"
        body="Placements, bookings aur payments ke numbers yahan un modules ke saath aayenge. Abhi sidebar se Staff, Services, Areas aur Settings kholein."
      />
    </AdminPage>
  );
}
