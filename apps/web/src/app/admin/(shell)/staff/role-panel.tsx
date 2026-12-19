'use client';

import type { Permission, StaffRole } from '@masi/core';
import { DEFAULT_ROLE_PERMISSIONS } from '@masi/core';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Panel } from '@/components/admin/panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PERMISSION_GROUPS } from '@/lib/admin/permissions';
import { cn } from '@/lib/utils';
import { saveRolePermissions } from './actions';

/** a-staff right panel: one role's permissions, editable after "Edit". */
export function RolePanel({
  role,
  permissions,
  isDefault,
  locked,
  roleLinks,
}: {
  role: StaffRole;
  permissions: string[];
  isDefault: boolean;
  locked: boolean;
  roleLinks: { role: StaffRole; label: string; href: string }[];
}) {
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(() => new Set(permissions));
  const [pending, start] = useTransition();
  const label = roleLinks.find((r) => r.role === role)?.label ?? role;
  const dirty = selected.size !== permissions.length || permissions.some((p) => !selected.has(p));

  const toggle = (p: Permission, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(p);
      else next.delete(p);
      return next;
    });

  const save = () =>
    start(async () => {
      const res = await saveRolePermissions(role, [...selected]);
      if (res.ok) {
        toast(`${label} ki permissions save`);
        setEditing(false);
      } else toast.error(res.message);
    });

  return (
    <Panel>
      <div className="flex items-center justify-between gap-3 border-b border-line-2 px-5 py-4">
        <DropdownMenu>
          <DropdownMenuTrigger
            className="text-left text-base font-extrabold hover:text-primary"
            aria-label="Role chunein"
          >
            Role: {label} <span className="text-muted-foreground">▾</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {roleLinks.map((r) => (
              <DropdownMenuItem key={r.role} asChild>
                <Link href={r.href} scroll={false}>
                  {r.label}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {locked ? (
          <Badge tone="m">
            <Lock /> Locked
          </Badge>
        ) : editing ? null : (
          <button
            type="button"
            className="text-[13px] font-bold text-primary hover:underline"
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
        )}
      </div>
      {locked ? (
        <p className="border-b border-line-2 px-5 py-3 text-[12.5px] text-muted-foreground">
          Super admin ke paas hamesha har permission hoti hai.
        </p>
      ) : !isDefault ? (
        <p className="border-b border-line-2 px-5 py-3 text-[12.5px] text-muted-foreground">
          Is role ki permissions default se badli gayi hain.
        </p>
      ) : null}
      <div className="max-h-[640px] overflow-y-auto">
        {PERMISSION_GROUPS.map((g) => (
          <div key={g.label}>
            <div className="bg-table-head px-5 py-2 text-[11px] font-extrabold tracking-[0.06em] text-muted-foreground uppercase">
              {g.label}
            </div>
            {g.items.map((it) => {
              const on = selected.has(it.key);
              return (
                <label
                  key={it.key}
                  className={cn(
                    'flex items-center justify-between gap-3 border-b border-line-2 px-4 py-3 text-[13.5px] font-semibold last:border-b-0',
                    editing && 'cursor-pointer hover:bg-muted/50',
                  )}
                >
                  {it.label}
                  <Checkbox
                    checked={on}
                    disabled={!editing || locked || pending}
                    className={!editing ? 'disabled:opacity-100' : undefined}
                    onCheckedChange={(v) => toggle(it.key, v === true)}
                    aria-label={it.label}
                  />
                </label>
              );
            })}
          </div>
        ))}
      </div>
      {editing ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line-2 px-5 py-4">
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => setSelected(new Set(DEFAULT_ROLE_PERMISSIONS[role]))}
          >
            Default pe wapas
          </Button>
          <span className="flex-1" />
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => {
              setSelected(new Set(permissions));
              setEditing(false);
            }}
          >
            Cancel
          </Button>
          <Button size="sm" disabled={pending || !dirty || selected.size === 0} onClick={save}>
            {pending ? 'Save ho raha hai…' : 'Save'}
          </Button>
          {selected.size === 0 ? (
            <p role="alert" className="w-full text-xs font-semibold text-danger">
              Role ko kam az kam ek permission chahiye.
            </p>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
