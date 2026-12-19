'use client';

import { STAFF_ROLE_LABELS, STAFF_ROLES, type StaffRole } from '@masi/core';
import { Ban, Check, MoreHorizontal, RotateCcw } from 'lucide-react';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { changeMember } from './actions';

export function MemberActions({
  userId,
  name,
  staffRole,
  status,
}: {
  userId: string;
  name: string;
  staffRole: StaffRole;
  status: 'invited' | 'active' | 'disabled';
}) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<
    null | { kind: 'role'; role: StaffRole } | { kind: 'disable' }
  >(null);

  const run = (patch: { staffRole?: StaffRole; status?: 'active' | 'disabled' }, done: string) =>
    start(async () => {
      const res = await changeMember(userId, patch);
      if (res.ok) {
        toast(done);
        setConfirm(null);
      } else toast.error(res.message);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`${name} ke actions`}
          disabled={pending || status === 'invited'}
          title={status === 'invited' ? 'Invite accept hone ke baad badal sakte hain' : undefined}
          className="inline-flex size-8 items-center justify-center rounded-[8px] text-muted-foreground hover:bg-muted disabled:opacity-40"
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-56">
          <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-extrabold tracking-[0.06em] text-muted-foreground uppercase">
            Role badlein
          </div>
          {STAFF_ROLES.map((r) => (
            <DropdownMenuItem
              key={r}
              disabled={r === staffRole}
              onSelect={() => setConfirm({ kind: 'role', role: r })}
            >
              {r === staffRole ? <Check /> : <span className="size-4" />}
              {STAFF_ROLE_LABELS[r]}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {status === 'disabled' ? (
            <DropdownMenuItem onSelect={() => run({ status: 'active' }, `${name} dobara active`)}>
              <RotateCcw /> Dobara active karein
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem tone="danger" onSelect={() => setConfirm({ kind: 'disable' })}>
              <Ban /> Account band karein
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(v) => !v && setConfirm(null)}
        pending={pending}
        title={
          confirm?.kind === 'disable'
            ? `${name} ka account band karein?`
            : `${name} ka role badlein?`
        }
        body={
          confirm?.kind === 'disable'
            ? 'Woh foran sign out ho jayenge aur admin nahi khol sakenge. Baad mein dobara active kar sakte hain.'
            : confirm?.kind === 'role'
              ? `${STAFF_ROLE_LABELS[staffRole]} → ${STAFF_ROLE_LABELS[confirm.role]}. Nayi permissions un ki agli request se lagengi.`
              : ''
        }
        tone={confirm?.kind === 'disable' ? 'destructive' : 'default'}
        confirmLabel={confirm?.kind === 'disable' ? 'Band karein' : 'Role badlein'}
        onConfirm={() => {
          if (confirm?.kind === 'disable') run({ status: 'disabled' }, `${name} ka account band`);
          else if (confirm?.kind === 'role')
            run({ staffRole: confirm.role }, `${name} ab ${STAFF_ROLE_LABELS[confirm.role]}`);
        }}
      />
    </>
  );
}
