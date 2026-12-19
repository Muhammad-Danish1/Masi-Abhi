import { catalog } from '@masi/contracts';
import { ChartNoAxesColumn } from 'lucide-react';
import type { Metadata } from 'next';
import { Kpi, KpiGrid } from '@/components/admin/kpi';
import { NoAccess } from '@/components/admin/no-access';
import { AdminPage } from '@/components/admin/page';
import { Panel, PanelHeader } from '@/components/admin/panel';
import { EmptyState, ErrorPanel } from '@/components/admin/states';
import { load } from '@/lib/admin/api';
import { getStaffMe } from '@/lib/admin/me';
import { AddAreaButton, AreasTable, CityPicker } from './areas-client';

export const metadata: Metadata = { title: 'Areas & coverage' };

export default async function AreasPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string }>;
}) {
  const me = await getStaffMe();
  if ('error' in me) return null;
  if (!me.permissions.has('areas.manage')) return <NoAccess what="Areas aur coverage" />;

  const [areas, cities] = await Promise.all([load(catalog.listAreas), load(catalog.listCities)]);
  const { city: cityParam } = await searchParams;
  const cityList = cities.data?.items ?? [];
  const city = cityList.find((c) => c.code === cityParam)?.code ?? 'lahore';
  const cityName = cityList.find((c) => c.code === city)?.name ?? 'Lahore';

  if (areas.error !== null) {
    return (
      <AdminPage crumb="Content" title="Areas & coverage">
        <ErrorPanel message={areas.error} />
      </AdminPage>
    );
  }
  const inCity = areas.data.items.filter((a) => a.city === city);
  const live = inCity.filter((a) => a.status === 'live');
  const comingSoon = inCity.filter((a) => a.status === 'coming_soon');
  const empty = live.filter((a) => a.workerCount === 0);
  const liveCities = cityList.filter((c) => c.live);
  const topWaitlist = cityList.filter((c) => !c.live).sort((a, b) => b.waitlist - a.waitlist)[0];

  return (
    <AdminPage
      crumb="Content"
      title="Areas & coverage"
      actions={
        <>
          <CityPicker cities={cityList.map((c) => ({ code: c.code, name: c.name }))} value={city} />
          <AddAreaButton
            cities={cityList.map((c) => ({ code: c.code, name: c.name }))}
            city={city}
          />
        </>
      }
    >
      <KpiGrid>
        <Kpi
          label="Live cities"
          value={liveCities.length}
          note={
            topWaitlist
              ? `${topWaitlist.name} · waitlist ${topWaitlist.waitlist.toLocaleString('en-PK')}`
              : undefined
          }
        />
        <Kpi
          label={`Live areas · ${cityName}`}
          value={live.length}
          note={`${comingSoon.length} coming soon`}
        />
        <Kpi
          label="Live areas bina masi ke"
          value={
            <span className={empty.length > 0 ? 'text-danger' : undefined}>{empty.length}</span>
          }
          note={
            empty.length > 0
              ? empty.map((a) => a.name).join(', ')
              : 'Har live area mein masiyan hain'
          }
          tone={empty.length > 0 ? 'down' : 'up'}
        />
      </KpiGrid>

      <Panel>
        <PanelHeader title="Requests vs free masiyan · today" />
        <EmptyState
          icon={ChartNoAxesColumn}
          title="Dispatch ke saath aayega"
          body="Har area ki aaj ki requests aur free masiyan one-time bookings aur dispatch (module ⑤) ke data se banengi."
        />
      </Panel>

      <Panel>
        <PanelHeader
          title={`Areas · ${cityName}`}
          description="Live switch band karne se area paused ho jata hai — wahan nayi requests nahi aayengi."
        />
        <AreasTable areas={inCity} cities={cityList.map((c) => ({ code: c.code, name: c.name }))} />
      </Panel>
    </AdminPage>
  );
}
