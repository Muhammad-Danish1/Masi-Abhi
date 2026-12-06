import { staff } from '@masi/contracts';
import type { Metadata } from 'next';
import { NoAccess } from '@/components/admin/no-access';
import { AdminPage } from '@/components/admin/page';
import { ErrorPanel } from '@/components/admin/states';
import { load } from '@/lib/admin/api';
import { getStaffMe } from '@/lib/admin/me';
import { SettingsForm } from './settings-form';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const me = await getStaffMe();
  if ('error' in me) return null;
  if (!me.permissions.has('settings.manage')) return <NoAccess what="Settings" />;

  const [settings, integrations] = await Promise.all([
    load(staff.getSettings),
    load(staff.listIntegrations),
  ]);
  if (settings.error !== null) {
    return (
      <AdminPage crumb="Admin" title="Settings">
        <ErrorPanel message={settings.error} />
      </AdminPage>
    );
  }
  return (
    <SettingsForm
      settings={settings.data}
      integrations={integrations.data?.items ?? null}
      integrationsError={integrations.error}
      canEditPricing={me.permissions.has('pricing.manage')}
    />
  );
}
