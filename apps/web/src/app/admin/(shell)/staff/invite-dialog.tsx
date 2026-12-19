'use client';

import { STAFF_ROLE_LABELS, STAFF_ROLES, type StaffRole } from '@masi/core';
import { Plus, ShieldCheck } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { ROLE_BLURBS } from '@/lib/admin/permissions';
import { cn } from '@/lib/utils';
import { inviteMember } from './actions';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function InviteButton({ areas }: { areas: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole | null>(null);
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const reset = () => {
    setFullName('');
    setEmail('');
    setRole(null);
    setAreaIds([]);
    setErrors({});
    setFormError(null);
  };

  const submit = () => {
    const e: Record<string, string> = {};
    if (fullName.trim().length < 2) e.fullName = 'Poora naam likhein';
    if (!EMAIL_RE.test(email.trim())) e.email = 'Sahi work email likhein';
    if (!role) e.staffRole = 'Role chunein';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length > 0 || !role) return;
    start(async () => {
      const res = await inviteMember({
        fullName: fullName.trim(),
        email: email.trim(),
        staffRole: role,
        areaIds,
      });
      if (res.ok) {
        toast(`Invite ${res.data.email} pe bhej diya`);
        setOpen(false);
        reset();
      } else {
        setErrors(res.fieldErrors);
        setFormError(res.message);
      }
    });
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (pending) return;
        setOpen(v);
        if (!v) reset();
      }}
    >
      <Dialog.Trigger asChild>
        <Button>
          <Plus /> Staff invite karein
        </Button>
      </Dialog.Trigger>
      <DialogContent>
        <DialogHeader
          title="Staff invite karein"
          description="Email pe invite link · 48 ghante valid"
        />
        <DialogBody>
          {formError ? (
            <p
              role="alert"
              className="rounded-[12px] bg-danger-soft px-3 py-2.5 text-[13px] font-semibold text-danger"
            >
              {formError}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <Field label="Naam" htmlFor="inv-name" error={errors.fullName}>
              <Input
                id="inv-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                aria-invalid={!!errors.fullName}
              />
            </Field>
            <Field label="Work email" htmlFor="inv-email" error={errors.email}>
              <Input
                id="inv-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!errors.email}
                placeholder="naam@masiabhi.pk"
              />
            </Field>
          </div>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Role">
            <span className="text-[13px] font-bold">Role</span>
            {STAFF_ROLES.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={role === r}
                onClick={() => setRole(r)}
                className={cn(
                  'flex items-center gap-3 rounded-[16px] border bg-card px-4 py-3 text-left transition-colors',
                  role === r
                    ? 'border-primary bg-primary-tint shadow-[0_0_0_1px_var(--masi-primary)]'
                    : 'hover:bg-muted/50',
                )}
              >
                <span
                  className={cn(
                    'inline-flex size-[22px] shrink-0 items-center justify-center rounded-full border-2',
                    role === r ? 'border-primary bg-primary' : 'border-[#C9C2B6]',
                  )}
                >
                  {role === r ? <span className="size-2 rounded-full bg-white" /> : null}
                </span>
                <span className="flex flex-col">
                  <span className="text-[14px] font-bold">{STAFF_ROLE_LABELS[r]}</span>
                  <span className="text-[12.5px] text-muted-foreground">{ROLE_BLURBS[r]}</span>
                </span>
              </button>
            ))}
            {errors.staffRole ? (
              <p role="alert" className="text-xs font-semibold text-danger">
                {errors.staffRole}
              </p>
            ) : null}
          </div>
          {areas.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-bold">
                Areas{' '}
                <span className="font-medium text-muted-foreground">(khaali = sab areas)</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {areas.map((a) => {
                  const on = areaIds.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setAreaIds((ids) => (on ? ids.filter((i) => i !== a.id) : [...ids, a.id]))
                      }
                      className={cn(
                        'h-8 rounded-full border px-3 text-[12.5px] font-bold',
                        on
                          ? 'border-primary bg-primary text-white'
                          : 'bg-card text-foreground hover:bg-muted',
                      )}
                    >
                      {a.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="flex items-center gap-2.5 rounded-[14px] bg-primary-soft p-3 text-[12.5px] text-[#2C4F4A]">
            <ShieldCheck className="size-[18px] shrink-0 text-primary" />
            2-step verification har staff ke liye lazmi hai — pehli login pe authenticator lagana
            hoga.
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={submit}>
            {pending ? 'Bhej rahe hain…' : 'Invite bhejein'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog.Root>
  );
}
