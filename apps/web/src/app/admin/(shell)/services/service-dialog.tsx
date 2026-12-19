'use client';

import { monthlySalaryTiers, TASKS, type Settings } from '@masi/core';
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
import { SERVICE_ICONS, TASK_LABELS } from '@/lib/admin/service-icons';
import { cn } from '@/lib/utils';
import { saveService } from './actions';
import { checkLocalized, emptyText, LocalizedFields, type Localized } from './localized-fields';
import type { AdminService } from './services-editor';

const NO_COURSE = 'none';
const rs = (paisa: number | null | undefined) => (paisa ? String(paisa / 100) : '');
const paisa = (v: string) => Math.round(Number(v || 0) * 100);
const validMoney = (v: string) => v.trim() === '' || (Number.isFinite(Number(v)) && Number(v) >= 0);

/** a-modal-service: create or edit a service (monthly add-ons, one-time rate, trial, training). */
export function ServiceDialog({
  service,
  pricing,
  courses,
  onClose,
}: {
  service: AdminService | null;
  pricing: Settings['pricing'];
  courses: { id: string; title: string }[] | null;
  onClose: () => void;
}) {
  const [code, setCode] = useState(service?.code ?? '');
  const [name, setName] = useState<Localized>(service?.name ?? emptyText());
  const [summary, setSummary] = useState<Localized>(service?.summary ?? emptyText());
  const [icon, setIcon] = useState(service?.icon ?? 'sparkles');
  const [tasks, setTasks] = useState<string[]>(service?.tasks ?? []);
  const [monthly, setMonthly] = useState(service?.offersMonthly ?? true);
  const [oneTime, setOneTime] = useState(service?.offersOneTime ?? false);
  const [addons, setAddons] = useState({
    partTime: rs(service?.monthlyAddonPaisa.partTime),
    fullDay: rs(service?.monthlyAddonPaisa.fullDay),
    liveIn: rs(service?.monthlyAddonPaisa.liveIn),
  });
  const [hourly, setHourly] = useState(rs(service?.hourlyRatePaisa));
  const [trial, setTrial] = useState(rs(service?.trialFeePaisa));
  const [minLevel, setMinLevel] = useState(String(service?.minLevel ?? 1));
  const [course, setCourse] = useState(service?.requiredCourseId ?? NO_COURSE);
  const [active, setActive] = useState(service?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const base = monthlySalaryTiers(
    { code: code || 'x', monthlyAddonPaisa: { partTime: 0, fullDay: 0, liveIn: 0 } },
    {
      fairRatePerHourPaisa: pricing.fairRatePerHourPaisa,
      salaryRoundingPaisa: pricing.salaryRoundingPaisa,
    },
  );

  const submit = () => {
    const e: Record<string, string> = {
      ...checkLocalized('name', name),
      ...checkLocalized('summary', summary),
    };
    if (!service && !/^[a-z0-9_]{2,40}$/.test(code))
      e.code = 'Chhote harf, number aur _ (jaise khana)';
    for (const [k, v] of Object.entries(addons)) if (!validMoney(v)) e[`addon.${k}`] = 'Sahi raqam';
    if (!validMoney(trial)) e.trial = 'Sahi raqam';
    if (oneTime && (!hourly.trim() || !validMoney(hourly) || Number(hourly) <= 0))
      e.hourly = 'Ghante ka rate likhein';
    if (!monthly && !oneTime) e.kind = 'Monthly ya one-time — kam az kam ek';
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length > 0) return;
    start(async () => {
      const res = await saveService(service?.id ?? null, {
        code: service?.code ?? code,
        name,
        summary,
        icon,
        tasks: tasks as (typeof TASKS)[number][],
        offersMonthly: monthly,
        offersOneTime: oneTime,
        monthlyAddonPaisa: {
          partTime: paisa(addons.partTime),
          fullDay: paisa(addons.fullDay),
          liveIn: paisa(addons.liveIn),
        },
        minLevel: Number(minLevel) as 1 | 2 | 3,
        requiredCourseId: course === NO_COURSE ? null : course,
        trialFeePaisa: trial.trim() ? paisa(trial) : null,
        hourlyRatePaisa: oneTime ? paisa(hourly) : null,
        active,
      });
      if (res.ok) {
        toast(service ? 'Service save ho gayi' : 'Nayi service ban gayi');
        onClose();
      } else {
        setErrors(res.fieldErrors);
        setFormError(res.message);
      }
    });
  };

  const tier = (key: 'partTime' | 'fullDay' | 'liveIn', label: string, sub: string) => (
    <div className="flex items-center gap-3 border-b border-line-2 px-4 py-3 last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13.5px] font-bold">{label}</span>
        <span className="text-[12px] text-muted-foreground">{sub}</span>
      </span>
      <span className="flex h-10 w-[130px] items-center gap-1 rounded-[12px] border bg-card px-3 text-[13.5px] focus-within:border-primary">
        + Rs
        <input
          inputMode="numeric"
          aria-label={`${label} add-on (Rs)`}
          className="min-w-0 flex-1 bg-transparent font-medium outline-none"
          value={addons[key]}
          disabled={!monthly || pending}
          onChange={(e) => setAddons((a) => ({ ...a, [key]: e.target.value }))}
        />
      </span>
    </div>
  );

  return (
    <Dialog.Root open onOpenChange={(v) => !v && !pending && onClose()}>
      <DialogContent wide>
        <DialogHeader
          title={service ? `Service · ${service.name['ur-Latn']}` : 'Nayi service'}
          description="Monthly + one-time · packages alag se"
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
          <LocalizedFields
            id="name"
            label="Naam"
            value={name}
            onChange={setName}
            errors={errors}
            disabled={pending}
          />
          <LocalizedFields
            id="summary"
            label="Chhota taaruf (app mein)"
            value={summary}
            onChange={setSummary}
            errors={errors}
            disabled={pending}
            multiline
          />
          <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
            <Field
              label="Code"
              htmlFor="svc-code"
              error={errors.code}
              hint={service ? 'Badla nahi ja sakta' : 'Jaise khana'}
            >
              <Input
                id="svc-code"
                size="sm"
                value={code}
                disabled={!!service || pending}
                onChange={(e) => setCode(e.target.value.toLowerCase())}
                aria-invalid={!!errors.code}
              />
            </Field>
            <Field label="Icon / category">
              <Select value={icon} onValueChange={setIcon} disabled={pending}>
                <SelectTrigger aria-label="Icon / category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SERVICE_ICONS.map((i) => (
                    <SelectItem key={i.key} value={i.key}>
                      <span className="flex items-center gap-2">
                        <i.icon className="size-4" /> {i.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Kam az kam level">
              <Select value={minLevel} onValueChange={setMinLevel} disabled={pending}>
                <SelectTrigger aria-label="Kam az kam level">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Level 1 · CNIC</SelectItem>
                  <SelectItem value="2">Level 2 · references</SelectItem>
                  <SelectItem value="3">Level 3 · police (bachay / buzurg)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-bold">Kaam ki qisam & skill add-on</span>
            <div className="rounded-[16px] border">
              <label className="flex items-center gap-3 border-b border-line-2 px-4 py-3">
                <Checkbox
                  checked={monthly}
                  onCheckedChange={(v) => setMonthly(v === true)}
                  aria-label="Monthly"
                  disabled={pending}
                />
                <span className="text-[13.5px] font-bold">Monthly hiring</span>
              </label>
              {tier('partTime', 'Part-time · 3 h', `Fair rate se: ${rupees(base.partTime)}`)}
              {tier('fullDay', 'Full day · 8 h', `Fair rate se: ${rupees(base.fullDay)}`)}
              {tier('liveIn', 'Live-in', `${rupees(base.liveIn)} + khana, kamra`)}
              <div className="flex items-center gap-3 px-4 py-3">
                <Checkbox
                  checked={oneTime}
                  onCheckedChange={(v) => setOneTime(v === true)}
                  aria-label="One-time"
                  disabled={pending}
                />
                <span className="flex-1 text-[13.5px] font-bold">One-time (per ghanta)</span>
                <span className="flex h-10 w-[130px] items-center gap-1 rounded-[12px] border bg-card px-3 text-[13.5px] focus-within:border-primary">
                  Rs
                  <input
                    inputMode="numeric"
                    aria-label="One-time rate per ghanta (Rs)"
                    className="min-w-0 flex-1 bg-transparent font-medium outline-none"
                    value={hourly}
                    disabled={!oneTime || pending}
                    onChange={(e) => setHourly(e.target.value)}
                  />
                </span>
              </div>
            </div>
            {[
              errors.kind,
              errors.hourly,
              ...['partTime', 'fullDay', 'liveIn'].map((k) => errors[`addon.${k}`]),
            ]
              .filter(Boolean)
              .map((m) => (
                <p key={m} role="alert" className="text-xs font-semibold text-danger">
                  {m}
                </p>
              ))}
            <p className="text-[12px] text-muted-foreground">
              Base rate Settings mein ({rupees(pricing.fairRatePerHourPaisa)} / ghanta). Yahan sirf
              is kaam ka add-on.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
            <Field
              label="Trial fee"
              htmlFor="svc-trial"
              error={errors.trial}
              hint="Khaali = trial nahi"
            >
              <span className="flex h-10 items-center gap-1 rounded-[12px] border bg-card px-3 text-[13.5px] focus-within:border-primary">
                Rs
                <input
                  id="svc-trial"
                  inputMode="numeric"
                  className="min-w-0 flex-1 bg-transparent font-medium outline-none"
                  value={trial}
                  disabled={pending}
                  onChange={(e) => setTrial(e.target.value)}
                />
              </span>
            </Field>
            <Field
              label="Training required"
              hint={courses === null ? 'Courses dekhne ki ijazat nahi' : undefined}
            >
              <Select
                value={course}
                onValueChange={setCourse}
                disabled={pending || courses === null}
              >
                <SelectTrigger aria-label="Training required">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_COURSE}>Koi nahi</SelectItem>
                  {(courses ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title}
                    </SelectItem>
                  ))}
                  {course !== NO_COURSE && !(courses ?? []).some((c) => c.id === course) ? (
                    <SelectItem value={course}>Mojooda course</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-bold">Kaam (masi ki skills se match)</span>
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
            <span className="text-[13.5px] font-bold">App mein dikhayein (active)</span>
            <Switch
              checked={active}
              onCheckedChange={setActive}
              aria-label="App mein dikhayein (active)"
              disabled={pending}
            />
          </label>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={submit}>
            {pending ? 'Save ho raha hai…' : service ? 'Save' : 'Service banayein'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog.Root>
  );
}
