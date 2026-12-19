import { Construction } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NAV_GROUPS } from '@/components/admin/nav';
import { NoAccess } from '@/components/admin/no-access';
import { AdminPage } from '@/components/admin/page';
import { EmptyState } from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import { getStaffMe } from '@/lib/admin/me';

/** Which build module brings each section still to come (docs/PHASE4_PLAN.md). */
const COMING: Record<string, string> = {
  workers: '② Workers & verification',
  placements: '③ Monthly hiring / ④ Placement ops',
  bench: '④ Placement ops',
  attendance: '④ Placement ops',
  customers: '④ Placement ops',
  bookings: '⑤ One-time bookings',
  dispatch: '⑤ One-time bookings',
  payments: '⑥ Money',
  promotions: '⑥ Money',
  crm: '⑦ Communication',
  complaints: '⑧ Support & safety',
  safety: '⑧ Support & safety',
  fraud: '⑧ Support & safety',
  training: '⑨ Training, content & reports',
  content: '⑨ Training, content & reports',
  reports: '⑨ Training, content & reports',
};

const items = NAV_GROUPS.flatMap((g) => g.items);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ rest: string[] }>;
}): Promise<Metadata> {
  const { rest } = await params;
  return { title: items.find((i) => i.key === rest[0])?.label ?? 'Admin' };
}

export default async function ComingSoon({ params }: { params: Promise<{ rest: string[] }> }) {
  const { rest } = await params;
  const item = items.find((i) => i.key === rest[0]);
  if (!item || !COMING[item.key]) notFound();
  const me = await getStaffMe();
  if ('error' in me) return null;
  if (!me.permissions.has(item.permission)) return <NoAccess what={item.label} />;
  return (
    <AdminPage crumb="Admin" title={item.label}>
      <EmptyState
        icon={Construction}
        title={`${item.label} jald aa raha hai`}
        body={`Yeh screen module ${COMING[item.key]} ke saath banegi.`}
        action={
          <Button variant="outline" asChild>
            <Link href="/admin">Dashboard pe wapas</Link>
          </Button>
        }
      />
    </AdminPage>
  );
}
