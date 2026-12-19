import { catalog, content, staff } from '@masi/contracts';
import type { Metadata } from 'next';
import { NoAccess } from '@/components/admin/no-access';
import { AdminPage } from '@/components/admin/page';
import { ErrorPanel } from '@/components/admin/states';
import { load } from '@/lib/admin/api';
import { getStaffMe } from '@/lib/admin/me';
import { ServicesEditor } from './services-editor';

export const metadata: Metadata = { title: 'Services, pricing & commission' };

export default async function ServicesPage() {
  const me = await getStaffMe();
  if ('error' in me) return null;
  if (!me.permissions.has('pricing.manage')) return <NoAccess what="Services aur pricing" />;

  const [cat, pricing, areas, courses] = await Promise.all([
    load(catalog.getAdminCatalog),
    load(staff.getPricing),
    me.permissions.has('areas.manage') ? load(catalog.listAreas) : Promise.resolve(null),
    me.permissions.has('training.manage') ? load(content.listAdminCourses) : Promise.resolve(null),
  ]);
  const failed = cat.error ?? pricing.error;
  if (failed !== null || !cat.data || !pricing.data) {
    return (
      <AdminPage crumb="Money" title="Services, pricing & commission">
        <ErrorPanel message={failed ?? 'Load nahi ho saka'} />
      </AdminPage>
    );
  }
  return (
    <ServicesEditor
      services={cat.data.items}
      pricing={pricing.data}
      areas={
        areas?.data?.items.map((a) => ({
          id: a.id,
          name: a.name,
          bps: a.priceMultiplierBps,
          status: a.status,
        })) ?? null
      }
      courses={courses?.data?.items.map((c) => ({ id: c.id, title: c.title['ur-Latn'] })) ?? null}
    />
  );
}
