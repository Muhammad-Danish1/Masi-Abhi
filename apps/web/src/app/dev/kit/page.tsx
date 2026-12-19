import { Bell, CalendarDays, Plus, Search, Siren } from 'lucide-react';
import { notFound } from 'next/navigation';
import { KitDemo } from './demo';
import { Kpi, KpiGrid } from '@/components/admin/kpi';
import { AdminPage, Split, Toolbar } from '@/components/admin/page';
import { KeyValue, Panel, PanelBody, PanelHeader } from '@/components/admin/panel';
import { Sidebar } from '@/components/admin/sidebar';
import { EmptyState, ErrorPanel } from '@/components/admin/states';
import { Avatar } from '@/components/ui/avatar';
import { Badge, CountBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Pager, Table, TBody, TD, TH, THead, TR, Who } from '@/components/ui/table';
import { PERMISSIONS } from '@masi/core';

export const metadata = { title: 'Component kit' };

async function noopLogout() {
  'use server';
}

/** Admin component gallery (development only) — compared against the design boards. */
export default function KitPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <div className="flex min-h-screen flex-wrap bg-background">
      <Sidebar
        user={{ id: 'hira', name: 'Hira Malik', roleLabel: 'Operations manager' }}
        permissions={PERMISSIONS}
        badges={{ workers: 14, complaints: 6, safety: 1, crm: 9 }}
        logoutAction={noopLogout}
      />
      <main className="flex min-w-0 flex-[999_1_560px] flex-col">
        <AdminPage
          crumb="Saturday, 6 Dec 2026 · Lahore"
          title="Component kit"
          actions={
            <>
              <label className="flex h-10 min-w-[180px] flex-[0_1_320px] items-center gap-2 rounded-[12px] border border-line bg-background px-3.5 text-[13.5px]">
                <Search className="size-4 text-faint" />
                <input
                  className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint"
                  placeholder="Search customer, masi, booking #"
                />
              </label>
              <Button variant="outline">
                <CalendarDays /> Last 30 days
              </Button>
              <Button variant="outline" size="icon" aria-label="Notifications">
                <Bell />
              </Button>
            </>
          }
        >
          <KpiGrid>
            <Kpi label="Active placements" value="312" note="▲ 18 this month" tone="up" />
            <Kpi label="One-time bookings today" value="48" note="▲ 12% vs last Sat" tone="up" />
            <Kpi label="Revenue · November" value="Rs 28.6L" note="▲ 9% vs Oct" tone="up" />
            <Kpi label="Verification queue" value="14" note="5 waiting > 48h" tone="down" />
            <Kpi label="Replacement SLA (48h)" value="94%" note="2 open requests" />
            <Kpi label="Open complaints" value="6" note="2 high priority" tone="down" />
          </KpiGrid>
          <Split
            main={
              <Panel>
                <PanelHeader
                  title="Needs attention"
                  actions={
                    <Badge tone="d" pill>
                      8 items
                    </Badge>
                  }
                />
                <Table>
                  <THead>
                    <tr>
                      <TH>Issue</TH>
                      <TH>Who</TH>
                      <TH>Since</TH>
                      <TH>Priority</TH>
                      <TH />
                    </tr>
                  </THead>
                  <TBody>
                    <TR highlight>
                      <TD className="font-bold">
                        <span className="inline-flex items-center gap-2">
                          <Siren className="size-4 text-danger" /> SOS active
                        </span>
                      </TD>
                      <TD>Nasreen Akhtar · Gulberg 3</TD>
                      <TD>4 min</TD>
                      <TD>
                        <Badge tone="d">Critical</Badge>
                      </TD>
                      <TD>
                        <Button variant="destructive" size="xs">
                          Open
                        </Button>
                      </TD>
                    </TR>
                    <TR>
                      <TD className="font-bold">Replacement due</TD>
                      <TD>
                        <Who
                          avatar={<Avatar seed="nida" size={32} />}
                          name="Nida Aslam"
                          sub="Gulberg 2"
                        />
                      </TD>
                      <TD>42 h</TD>
                      <TD>
                        <Badge tone="a">High</Badge>
                      </TD>
                      <TD>
                        <Button variant="outline" size="xs">
                          Assign
                        </Button>
                      </TD>
                    </TR>
                  </TBody>
                </Table>
                <Pager page={2} pageSize={20} total={312} hrefFor={(p) => `?page=${p}`} />
              </Panel>
            }
            aside={
              <Panel>
                <PanelHeader title="Booking #MA-20481" description="Deep clean · DHA Phase 5" />
                <PanelBody className="flex flex-col gap-2.5">
                  <KeyValue label="Package" value="Rs 5,600" />
                  <KeyValue label="Discount" value="− Rs 300" />
                  <KeyValue label="Total" value="Rs 5,300" total />
                </PanelBody>
              </Panel>
            }
          />
          <Panel>
            <PanelHeader
              title="Forms"
              actions={
                <Button>
                  <Plus /> Add service
                </Button>
              }
            />
            <PanelBody className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4">
              <Field label="Default">
                <Input placeholder="Apna naam likhein" />
              </Field>
              <Field label="Error" error="Sahi CNIC number likhein">
                <Input defaultValue="12345" aria-invalid />
              </Field>
              <KitDemo />
            </PanelBody>
          </Panel>
          <Panel>
            <PanelHeader title="Tags, buttons, states" />
            <PanelBody className="flex flex-col gap-4">
              <Toolbar>
                <Badge tone="s">Verified</Badge>
                <Badge tone="a">Pending</Badge>
                <Badge tone="d">Cancelled</Badge>
                <Badge tone="p">Monthly</Badge>
                <Badge tone="m">Draft</Badge>
                <Badge tone="i">Info</Badge>
                <Badge tone="solid">BEST MATCH</Badge>
                <CountBadge count={3} />
              </Toolbar>
              <Toolbar>
                <Button>Primary</Button>
                <Button variant="marigold">Accent</Button>
                <Button variant="dark">Dark</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="soft">Soft</Button>
                <Button variant="destructive">Danger</Button>
                <Button variant="danger-outline">Danger outline</Button>
                <Button disabled>Disabled</Button>
                <Button size="xs" variant="outline">
                  XS 32
                </Button>
              </Toolbar>
              <div className="flex gap-3">
                <Skeleton className="h-10 w-40" />
                <Skeleton className="h-10 flex-1" />
              </div>
              <ErrorPanel
                message="Data load nahi hua — internet check karein."
                action={
                  <Button size="xs" variant="outline">
                    Retry
                  </Button>
                }
              />
              <EmptyState title="Koi complaint nahi" body="Nayi complaints yahan dikhengi." />
            </PanelBody>
          </Panel>
        </AdminPage>
      </main>
    </div>
  );
}
