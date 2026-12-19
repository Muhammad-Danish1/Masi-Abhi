import { catalog, staff } from '@masi/contracts';
import { STAFF_ROLES, type StaffRole } from '@masi/core';
import { History, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { NoAccess } from '@/components/admin/no-access';
import { AdminPage, Split } from '@/components/admin/page';
import { Panel, PanelHeader } from '@/components/admin/panel';
import { EmptyState, ErrorPanel } from '@/components/admin/states';
import { Badge } from '@/components/ui/badge';
import { Pager, Table, TBody, TD, TH, THead, TR, Who } from '@/components/ui/table';
import { load } from '@/lib/admin/api';
import { ago, clockTime, initials } from '@/lib/admin/format';
import { getStaffMe, requestTime, ROLE_LABELS } from '@/lib/admin/me';
import { ROLE_TONES } from '@/lib/admin/permissions';
import { InviteButton } from './invite-dialog';
import { MemberActions } from './member-actions';
import { RolePanel } from './role-panel';
import { StaffSearch } from './staff-search';

export const metadata: Metadata = { title: 'Staff, roles & audit log' };

const PAGE_SIZE = 20;
const AUDIT_SIZE = 8;

const STATUS: Record<string, { label: string; tone: 's' | 'a' | 'm' }> = {
  active: { label: 'Active', tone: 's' },
  invited: { label: 'Invite pending', tone: 'a' },
  disabled: { label: 'Disabled', tone: 'm' },
};

type Search = { page?: string; q?: string; role?: string; audit?: string };

export default async function StaffPage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await getStaffMe();
  if ('error' in me) return null;
  if (!me.permissions.has('staff.manage')) return <NoAccess what="Staff aur roles" />;

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const auditPage = Math.max(1, Number(sp.audit) || 1);
  const role: StaffRole = STAFF_ROLES.includes(sp.role as StaffRole)
    ? (sp.role as StaffRole)
    : 'support_agent';
  const q = sp.q?.trim() || undefined;

  const [team, areas, perms, audit] = await Promise.all([
    load(staff.listStaff, { input: { page, pageSize: PAGE_SIZE, q } }),
    me.permissions.has('areas.manage') ? load(catalog.listAreas) : Promise.resolve(null),
    load(staff.getRolePermissions, { params: { staffRole: role } }),
    me.permissions.has('audit.view')
      ? load(staff.listAuditLogs, { input: { page: auditPage, pageSize: AUDIT_SIZE } })
      : Promise.resolve(null),
  ]);

  const areaNames = new Map((areas?.data?.items ?? []).map((a) => [a.id, a.name]));
  const areaOptions = (areas?.data?.items ?? []).map((a) => ({ id: a.id, name: a.name }));
  const href = (patch: Partial<Search>) => {
    const params = new URLSearchParams();
    const merged = { ...sp, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) params.set(k, String(v));
    const s = params.toString();
    return s ? `/admin/staff?${s}` : '/admin/staff';
  };
  const now = new Date(await requestTime()).getTime();

  return (
    <AdminPage
      crumb="Admin"
      title="Staff, roles & audit log"
      actions={<InviteButton areas={areaOptions} />}
    >
      <Split
        main={
          <>
            <Panel>
              <PanelHeader
                title={`Team · ${team.data?.total ?? '—'}`}
                actions={<StaffSearch defaultValue={q ?? ''} />}
              />
              {team.error !== null ? (
                <div className="p-5">
                  <ErrorPanel message={team.error} />
                </div>
              ) : team.data.items.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title={q ? `"${q}" se koi nahi mila` : 'Abhi team mein koi nahi'}
                  body={
                    q
                      ? 'Naam ya email ka koi aur hissa likh kar dekhein.'
                      : 'Pehla member invite karein.'
                  }
                />
              ) : (
                <>
                  <Table>
                    <THead>
                      <TR>
                        <TH>Naam</TH>
                        <TH>Role</TH>
                        <TH>Areas</TH>
                        <TH>Last active</TH>
                        <TH>Status</TH>
                        <TH className="w-12">
                          <span className="sr-only">Actions</span>
                        </TH>
                      </TR>
                    </THead>
                    <TBody>
                      {team.data.items.map((m) => {
                        const status = STATUS[m.status] ?? { label: m.status, tone: 'm' as const };
                        const names = m.areaIds.map((id) => areaNames.get(id)).filter(Boolean);
                        return (
                          <TR key={m.userId} data-testid={`member-${m.email}`}>
                            <TD>
                              <Who
                                avatar={
                                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-extrabold text-primary">
                                    {initials(m.fullName)}
                                  </span>
                                }
                                name={
                                  <>
                                    {m.fullName}
                                    {m.userId === me.id ? (
                                      <span className="ml-1.5 text-xs font-semibold text-muted-foreground">
                                        (aap)
                                      </span>
                                    ) : null}
                                  </>
                                }
                                sub={m.email}
                              />
                            </TD>
                            <TD>
                              <Badge tone={ROLE_TONES[m.staffRole]}>
                                {ROLE_LABELS[m.staffRole]}
                              </Badge>
                            </TD>
                            <TD wrap>
                              {m.areaIds.length === 0
                                ? 'All'
                                : names.length > 0
                                  ? names.join(', ')
                                  : `${m.areaIds.length} areas`}
                            </TD>
                            <TD>{m.status === 'invited' ? '—' : ago(m.lastSeenAt, now)}</TD>
                            <TD>
                              <Badge tone={status.tone}>{status.label}</Badge>
                            </TD>
                            <TD>
                              {m.userId === me.id ? null : (
                                <MemberActions
                                  userId={m.userId}
                                  name={m.fullName}
                                  staffRole={m.staffRole}
                                  status={m.status}
                                />
                              )}
                            </TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                  {team.data.total > PAGE_SIZE ? (
                    <Pager
                      page={page}
                      pageSize={PAGE_SIZE}
                      total={team.data.total}
                      hrefFor={(p) => href({ page: String(p) })}
                    />
                  ) : null}
                </>
              )}
            </Panel>

            {audit ? (
              <Panel>
                <PanelHeader
                  title="Audit log"
                  description="Har staff action yahan likha jata hai — badla nahi ja sakta."
                />
                {audit.error !== null ? (
                  <div className="p-5">
                    <ErrorPanel message={audit.error} />
                  </div>
                ) : audit.data.items.length === 0 ? (
                  <EmptyState icon={History} title="Abhi koi action nahi" />
                ) : (
                  <>
                    <Table>
                      <THead>
                        <TR>
                          <TH>Waqt</TH>
                          <TH>Kis ne</TH>
                          <TH>Kya kiya</TH>
                          <TH>Record</TH>
                          <TH>IP</TH>
                        </TR>
                      </THead>
                      <TBody>
                        {audit.data.items.map((log) => (
                          <TR key={log.id}>
                            <TD title={log.createdAt}>{clockTime(log.createdAt)}</TD>
                            <TD>{log.actor?.name ?? 'System'}</TD>
                            <TD wrap>{log.summary}</TD>
                            <TD className="text-muted-foreground">{log.entityType}</TD>
                            <TD className="tabular-nums text-muted-foreground">{log.ip ?? '—'}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                    <Pager
                      page={auditPage}
                      pageSize={AUDIT_SIZE}
                      total={audit.data.total}
                      hrefFor={(p) => href({ audit: String(p) })}
                    />
                  </>
                )}
              </Panel>
            ) : null}
          </>
        }
        aside={
          perms.error !== null ? (
            <ErrorPanel message={perms.error} />
          ) : (
            <RolePanel
              key={`${perms.data.staffRole}:${perms.data.permissions.join(',')}`}
              role={perms.data.staffRole}
              permissions={perms.data.permissions}
              isDefault={perms.data.isDefault}
              locked={perms.data.locked}
              roleLinks={STAFF_ROLES.map((r) => ({
                role: r,
                label: ROLE_LABELS[r],
                href: href({ role: r }),
              }))}
            />
          )
        }
      />
      <p className="text-xs text-muted-foreground">
        Har staff member ke liye 2-step verification lazmi hai — is ke baghair admin nahi khulta.{' '}
        <Link href="/admin/settings" className="font-bold text-primary hover:underline">
          Settings
        </Link>
      </p>
    </AdminPage>
  );
}
