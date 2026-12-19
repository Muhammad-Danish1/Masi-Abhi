'use client';

import { TASKS } from '@masi/core';
import { Dialog } from 'radix-ui';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { rupees } from '@/lib/admin/format';
import { TASK_LABELS } from '@/lib/admin/service-icons';
import { cn } from '@/lib/utils';
import { savePackage } from './actions';
import { checkLocalized, emptyText, LocalizedFields, type Localized } from './localized-fields';
import type { AdminPackage } from './services-editor';

const num = (v: string) => Number(v);

/** Create or edit a one-time package: price, masi payout, size and duration. */
export function PackageDialog({
  pkg,
  services,
  onClose,
}: {
  pkg: AdminPackage | null;
  services: { id: string; name: string; tasks: string[] }[];
  onClose: () => void;
}) {
  const [serviceId, setServiceId] = useState(pkg?.serviceId ?? services[0]?.id ?? '');
  const [code, setCode] = useState(pkg?.code ?? '');
  const [name, setName] = useState<Localized>(pkg?.name ?? emptyText());
  const [description, setDescription] = useState<Localized>(pkg?.description ?? emptyText());
  const [hours, setHours] = useState(pkg ? String(pkg.durationMinutes / 60) : '3');
  const [workers, setWorkers] = useState(String(pkg?.workers ?? 1));
  const [perWorker, setPerWorker] = useState(pkg?.perWorker ?? false);
  const [price, setPrice] = useState(pkg ? String(pkg.pricePaisa / 100) : '');
  const [payout, setPayout] = useState(pkg ? String(pkg.payoutPerWorkerPaisa / 100) : '');
  const [isAddon, setIsAddon] = useState(pkg?.isAddon ?? false);
  const [tasks, setTasks] = useState<string[]>(pkg?.tasks ?? []);
  const [active, setActive] = useState(pkg?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const pricePaisa = Math.round(num(price) * 100) || 0;
  const payoutPaisa = Math.round(num(payout) * 100) || 0;
  const w = Math.max(1, Math.floor(num(workers)) || 1);
  const totalPayout = perWorker ? payoutPaisa : payoutPaisa * w;
  const margin = pricePaisa - totalPayout;

  const submit = () => {
    const e: Record<string, string> = {
      ...checkLocalized('name', name),
      ...checkLocalized('description', description),
    };
    if (!pkg && !/^[a-z0-9_]{2,40}$/.test(code)) e.code = 'Chhote harf, number aur _';
    if (!serviceId) e.serviceId = 'Service chunein';
    const mins = Math.round(num(hours) * 60);
    if (!(mins >= 30 && mins <= 16 * 60)) e.durationMinutes = '0.5 se 16 ghante';
    if (!(w >= 1 && w <= 6)) e.workers = '1 se 6';
    if (!(pricePaisa > 0)) e.pricePaisa = 'Price likhein';
    if (!(payoutPaisa >= 0) || payout.trim() === '')
      e.payoutPerWorkerPaisa = 'Masi ki payout likhein';
    else if (totalPayout > pricePaisa)
      e.payoutPerWorkerPaisa = 'Payout price se zyada nahi ho sakti';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length > 0) return;
    start(async () => {
      const res = await savePackage(pkg?.id ?? null, {
        serviceId,
        code: pkg?.code ?? code,
        name,
        description,
        durationMinutes: mins,
        workers: w,
        perWorker,
        pricePaisa,
        payoutPerWorkerPaisa: payoutPaisa,
        isAddon,
        tasks: tasks as (typeof TASKS)[number][],
        active,
      });
      if (res.ok) {
        toast(pkg ? 'Package save ho gaya' : 'Naya package ban gaya');
        onClose();
      } else {
        setErrors(res.fieldErrors);
        setFormError(res.message);
      }
    });
  };

  const money = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    hint?: string,
  ) => (
    <Field label={label} htmlFor={id} error={errors[id]} hint={hint}>
      <span
        className={cn(
          'flex h-10 items-center gap-1 rounded-[12px] border bg-card px-3 text-[13.5px] focus-within:border-primary',
          errors[id] && 'border-destructive',
        )}
      >
        Rs
        <input
          id={id}
          inputMode="numeric"
          className="min-w-0 flex-1 bg-transparent font-medium outline-none"
          value={value}
          disabled={pending}
          onChange={(e) => set(e.target.value)}
        />
      </span>
    </Field>
  );

  return (
    <Dialog.Root open onOpenChange={(v) => !v && !pending && onClose()}>
      <DialogContent wide>
        <DialogHeader
          title={pkg ? `Package · ${pkg.name['ur-Latn']}` : 'Naya package'}
          description="Fixed price · masi ki payout pehle se tay"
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
          <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
            <Field label="Service" error={errors.serviceId}>
              <Select value={serviceId} onValueChange={setServiceId} disabled={!!pkg || pending}>
                <SelectTrigger aria-label="Service">
                  <SelectValue placeholder="Service chunein" />
                </SelectTrigger>
                <SelectContent>
                  {services.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label="Code"
              htmlFor="pkg-code"
              error={errors.code}
              hint={pkg ? 'Badla nahi ja sakta' : 'Jaise kitchen_deep'}
            >
              <Input
                id="pkg-code"
                size="sm"
                value={code}
                disabled={!!pkg || pending}
                onChange={(e) => setCode(e.target.value.toLowerCase())}
                aria-invalid={!!errors.code}
              />
            </Field>
          </div>
          <LocalizedFields
            id="name"
            label="Naam"
            value={name}
            onChange={setName}
            errors={errors}
            disabled={pending}
          />
          <LocalizedFields
            id="description"
            label="Kya shamil hai"
            value={description}
            onChange={setDescription}
            errors={errors}
            disabled={pending}
            multiline
          />
          <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
            <Field label="Duration (ghante)" htmlFor="pkg-hours" error={errors.durationMinutes}>
              <Input
                id="pkg-hours"
                size="sm"
                inputMode="decimal"
                value={hours}
                disabled={pending}
                onChange={(e) => setHours(e.target.value)}
              />
            </Field>
            <Field label="Masiyan" htmlFor="pkg-workers" error={errors.workers}>
              <Input
                id="pkg-workers"
                size="sm"
                inputMode="numeric"
                value={workers}
                disabled={pending}
                onChange={(e) => setWorkers(e.target.value)}
              />
            </Field>
            <label className="flex items-end gap-2.5 pb-2 text-[13px] font-semibold">
              <Checkbox
                checked={perWorker}
                onCheckedChange={(v) => setPerWorker(v === true)}
                disabled={pending}
                aria-label="Price per masi"
              />
              Price per masi (customer jitni chahe)
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
            {money(
              'pricePaisa',
              perWorker ? 'Customer price (per masi)' : 'Customer price',
              price,
              setPrice,
            )}
            {money('payoutPerWorkerPaisa', 'Masi gets (har masi)', payout, setPayout)}
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-bold">Our margin</span>
              <span
                className={cn(
                  'flex h-10 items-center text-[15px] font-extrabold',
                  margin < 0 && 'text-danger',
                )}
              >
                {rupees(margin)} · {pricePaisa > 0 ? Math.round((margin / pricePaisa) * 100) : 0}%
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-bold">Kaam</span>
            <div className="flex flex-wrap gap-2">
              {TASKS.map((t) => {
                const on = tasks.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    disabled={pending}
                    onClick={() => setTasks((x) => (on ? x.filter((i) => i !== t) : [...x, t]))}
                    className={cn(
                      'h-8 rounded-full border px-3 text-[12.5px] font-bold',
                      on ? 'border-primary bg-primary text-white' : 'bg-card hover:bg-muted',
                    )}
                  >
                    {TASK_LABELS[t] ?? t}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3">
            <span className="text-[13.5px] font-bold">Add-on (kisi aur package ke saath hi)</span>
            <Switch
              checked={isAddon}
              onCheckedChange={setIsAddon}
              aria-label="Add-on"
              disabled={pending}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-[13.5px] font-bold">App mein dikhayein (active)</span>
            <Switch
              checked={active}
              onCheckedChange={setActive}
              aria-label="Package active"
              disabled={pending}
            />
          </label>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={submit}>
            {pending ? 'Save ho raha hai…' : pkg ? 'Save' : 'Package banayein'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog.Root>
  );
}
