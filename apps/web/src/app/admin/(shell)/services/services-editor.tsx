'use client';

import type { catalog } from '@masi/contracts';
import { monthlySalaryTiers, type Settings } from '@masi/core';
import { PackageOpen, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import type { z } from 'zod';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { AdminPage, Split } from '@/components/admin/page';
import { Panel, PanelHeader } from '@/components/admin/panel';
import { EmptyState, ErrorPanel } from '@/components/admin/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { rupees } from '@/lib/admin/format';
import { serviceIcon } from '@/lib/admin/service-icons';
import { cn } from '@/lib/utils';
import { publishChanges } from './actions';
import { PackageDialog } from './package-dialog';
import { ServiceDialog } from './service-dialog';

export type AdminService = z.infer<typeof catalog.adminService>;
export type AdminPackage = z.infer<typeof catalog.adminPackage>;
type Pricing = Settings['pricing'];

/** Fees on the right; `unit` says how the stored integer is shown. */
const FEES: { key: keyof Pricing; label: string; unit: 'pct' | 'rs'; hint?: string }[] = [
  {
    key: 'placementFeeBps',
    label: 'Placement fee',
    unit: 'pct',
    hint: '% of 1 month · 2 qist: aadhi agreement pe, aadhi 30 din baad',
  },
  {
    key: 'bringOwnFeePaisa',
    label: 'Apni masi laayein fee',
    unit: 'rs',
    hint: 'Ek dafa · verification + police indraj + agreement · masi se kabhi nahi',
  },
  { key: 'oneTimeCommissionBps', label: 'One-time commission', unit: 'pct' },
  { key: 'platformFeeOneTimePaisa', label: 'Platform fee per booking', unit: 'rs' },
  { key: 'platformFeeTrialPaisa', label: 'Platform fee per trial', unit: 'rs' },
  {
    key: 'lateCancellationFeePaisa',
    label: 'Late cancellation fee',
    unit: 'rs',
    hint: 'Masi assign hone ke baad',
  },
  {
    key: 'lateCancellationWorkerShareBps',
    label: 'Late cancellation · masi ka hissa',
    unit: 'pct',
  },
];

const toShown = (unit: 'pct' | 'rs', v: number) => String(unit === 'pct' ? v / 100 : v / 100);
const toStored = (v: string) => Math.round(Number(v) * 100);

function minutes(m: number) {
  if (m < 60) return `${m} m`;
  return m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} m`;
}

export function ServicesEditor({
  services,
  pricing,
  areas,
  courses,
}: {
  services: AdminService[];
  pricing: Pricing;
  areas: { id: string; name: string; bps: number; status: string }[] | null;
  courses: { id: string; title: string }[] | null;
}) {
  const [pkgDraft, setPkgDraft] = useState<Record<string, { price?: string; active?: boolean }>>(
    {},
  );
  const [svcDraft, setSvcDraft] = useState<Record<string, boolean>>({});
  const [feeDraft, setFeeDraft] = useState<Partial<Record<keyof Pricing, string>>>({});
  const [editingPrice, setEditingPrice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [serviceDialog, setServiceDialog] = useState<AdminService | 'new' | null>(null);
  const [packageDialog, setPackageDialog] = useState<AdminPackage | 'new' | null>(null);
  const [pending, start] = useTransition();

  const packages = useMemo(
    () =>
      services
        .filter((s) => s.offersOneTime || s.packages.length > 0)
        .flatMap((s) => s.packages.map((p) => ({ ...p, serviceName: s.name['ur-Latn'] }))),
    [services],
  );
  const monthly = services.filter((s) => s.offersMonthly);

  // ── Staged changes ────────────────────────────────────────────────────────
  const changes = useMemo(() => {
    const errs: Record<string, string> = {};
    const pkgs: { id: string; pricePaisa?: number; active?: boolean }[] = [];
    for (const p of packages) {
      const d = pkgDraft[p.id];
      if (!d) continue;
      const change: { id: string; pricePaisa?: number; active?: boolean } = { id: p.id };
      if (d.price !== undefined) {
        const n = Number(d.price);
        if (!d.price.trim() || !Number.isFinite(n) || n <= 0)
          errs[`pkg.${p.id}`] = 'Sahi price likhein';
        else if (toStored(d.price) !== p.pricePaisa) change.pricePaisa = toStored(d.price);
      }
      if (d.active !== undefined && d.active !== p.active) change.active = d.active;
      if (change.pricePaisa !== undefined || change.active !== undefined) pkgs.push(change);
    }
    const svcs = services.flatMap((s) => {
      const active = svcDraft[s.id];
      return active !== undefined && active !== s.active ? [{ id: s.id, active }] : [];
    });
    const fees: Record<string, number> = {};
    for (const f of FEES) {
      const v = feeDraft[f.key];
      if (v === undefined) continue;
      const n = Number(v);
      if (!v.trim() || !Number.isFinite(n) || n < 0) errs[`fee.${f.key}`] = 'Sahi number likhein';
      else if (f.unit === 'pct' && n > 100) errs[`fee.${f.key}`] = '100% se zyada nahi';
      else if (toStored(v) !== pricing[f.key]) fees[f.key] = toStored(v);
    }
    const surcharge = feeDraft.nightSundaySurchargeBps;
    if (surcharge !== undefined) {
      const n = Number(surcharge);
      if (!surcharge.trim() || !Number.isFinite(n) || n < 0 || n > 100)
        errs['fee.nightSundaySurchargeBps'] = '0–100%';
      else if (toStored(surcharge) !== pricing.nightSundaySurchargeBps)
        fees.nightSundaySurchargeBps = toStored(surcharge);
    }
    return { pkgs, svcs, fees, errs, count: pkgs.length + svcs.length + Object.keys(fees).length };
  }, [packages, services, pkgDraft, svcDraft, feeDraft, pricing]);

  const discard = () => {
    setPkgDraft({});
    setSvcDraft({});
    setFeeDraft({});
    setErrors({});
    setFormError(null);
    setEditingPrice(null);
  };

  const askPublish = () => {
    setErrors(changes.errs);
    setFormError(null);
    if (Object.keys(changes.errs).length > 0) {
      setFormError('Kuch values theek karein, phir publish karein.');
      return;
    }
    setConfirm(true);
  };

  const publish = () =>
    start(async () => {
      const res = await publishChanges({
        packages: changes.pkgs,
        services: changes.svcs,
        pricing: Object.keys(changes.fees).length ? changes.fees : undefined,
      });
      setConfirm(false);
      if (res.ok) {
        toast('Changes publish ho gaye — naye prices nayi requests pe lagenge');
        discard();
      } else setFormError(res.message);
    });

  const feeValue = (key: keyof Pricing, unit: 'pct' | 'rs') =>
    feeDraft[key] ?? toShown(unit, pricing[key]);
  const fairRate = pricing.fairRatePerHourPaisa;

  return (
    <AdminPage
      crumb="Money"
      title="Services, pricing & commission"
      actions={
        <>
          {changes.count > 0 ? (
            <Badge tone="a" pill data-testid="unsaved">
              {changes.count} unsaved {changes.count === 1 ? 'change' : 'changes'}
            </Badge>
          ) : null}
          <Button variant="outline" disabled={changes.count === 0 || pending} onClick={discard}>
            Discard
          </Button>
          <Button disabled={changes.count === 0 || pending} onClick={askPublish}>
            {pending ? 'Publish ho raha hai…' : 'Publish changes'}
          </Button>
        </>
      }
    >
      {formError ? <ErrorPanel message={formError} /> : null}
      <Split
        main={
          <>
            <Panel>
              <PanelHeader
                title={`Monthly services · fair salary (${rupees(fairRate)} / ghanta)`}
                actions={
                  <Button variant="outline" size="sm" onClick={() => setServiceDialog('new')}>
                    <Plus /> Service
                  </Button>
                }
              />
              {monthly.length === 0 ? (
                <EmptyState
                  icon={PackageOpen}
                  title="Koi monthly service nahi"
                  body="+ Service se pehli service banayein."
                />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Service</TH>
                      <TH>Part-time · 3 h</TH>
                      <TH>Full day · 8 h</TH>
                      <TH>Live-in</TH>
                      <TH>Skill add-on</TH>
                      <TH>Trial fee</TH>
                      <TH>Active</TH>
                      <TH className="w-10">
                        <span className="sr-only">Edit</span>
                      </TH>
                    </TR>
                  </THead>
                  <TBody>
                    {monthly.map((s) => {
                      const tiers = monthlySalaryTiers(s, {
                        fairRatePerHourPaisa: pricing.fairRatePerHourPaisa,
                        salaryRoundingPaisa: pricing.salaryRoundingPaisa,
                      });
                      const active = svcDraft[s.id] ?? s.active;
                      const addon = s.monthlyAddonPaisa;
                      const Icon = serviceIcon(s.icon);
                      return (
                        <TR
                          key={s.id}
                          className={cn(
                            svcDraft[s.id] !== undefined &&
                              svcDraft[s.id] !== s.active &&
                              'bg-primary-tint',
                          )}
                        >
                          <TD>
                            <span className="flex items-center gap-2 font-bold">
                              <Icon className="size-4 text-primary" />
                              {s.name['ur-Latn']}
                            </span>
                          </TD>
                          <TD>{rupees(tiers.partTime)}</TD>
                          <TD>{rupees(tiers.fullDay)}</TD>
                          <TD>{rupees(tiers.liveIn)} + kamra</TD>
                          <TD>
                            {addon.partTime || addon.fullDay || addon.liveIn
                              ? `+ ${rupees(Math.max(addon.partTime, addon.fullDay, addon.liveIn))}`
                              : '—'}
                          </TD>
                          <TD>{s.trialFeePaisa === null ? '—' : rupees(s.trialFeePaisa)}</TD>
                          <TD>
                            <Switch
                              aria-label={`${s.name['ur-Latn']} active`}
                              checked={active}
                              disabled={pending}
                              onCheckedChange={(v) => setSvcDraft((d) => ({ ...d, [s.id]: v }))}
                            />
                          </TD>
                          <TD>
                            <button
                              type="button"
                              aria-label={`${s.name['ur-Latn']} edit`}
                              className="inline-flex size-8 items-center justify-center rounded-[8px] text-muted-foreground hover:bg-muted"
                              onClick={() => setServiceDialog(s)}
                            >
                              <Pencil className="size-4" />
                            </button>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              )}
            </Panel>

            <Panel>
              <PanelHeader
                title="One-time packages · fixed price"
                actions={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPackageDialog('new')}
                    disabled={services.length === 0}
                  >
                    <Plus /> Package
                  </Button>
                }
              />
              {packages.length === 0 ? (
                <EmptyState
                  icon={PackageOpen}
                  title="Koi package nahi"
                  body="+ Package se one-time package banayein."
                />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Package</TH>
                      <TH>Duration</TH>
                      <TH>Masiyan</TH>
                      <TH>Customer price</TH>
                      <TH>Masi gets</TH>
                      <TH>Our margin</TH>
                      <TH>Active</TH>
                      <TH className="w-10">
                        <span className="sr-only">Edit</span>
                      </TH>
                    </TR>
                  </THead>
                  <TBody>
                    {packages.map((p) => {
                      const d = pkgDraft[p.id];
                      const priceText = d?.price ?? String(p.pricePaisa / 100);
                      const price =
                        d?.price !== undefined && Number(d.price) > 0
                          ? toStored(d.price)
                          : p.pricePaisa;
                      const payout = p.perWorker
                        ? p.payoutPerWorkerPaisa
                        : p.payoutPerWorkerPaisa * p.workers;
                      const margin = price - payout;
                      const edited = changes.pkgs.some((c) => c.id === p.id);
                      const active = d?.active ?? p.active;
                      const err = errors[`pkg.${p.id}`];
                      return (
                        <TR
                          key={p.id}
                          className={cn(edited && 'bg-primary-tint')}
                          data-testid={`pkg-${p.code}`}
                        >
                          <TD>
                            <span className="flex flex-col">
                              <span className="font-bold">
                                {p.name['ur-Latn']}
                                {edited ? (
                                  <Badge tone="a" className="ml-2">
                                    Edited
                                  </Badge>
                                ) : null}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {p.serviceName}
                                {p.isAddon ? ' · add-on' : ''}
                              </span>
                            </span>
                          </TD>
                          <TD>{minutes(p.durationMinutes)}</TD>
                          <TD>{p.isAddon ? '—' : p.perWorker ? `${p.workers}+` : p.workers}</TD>
                          <TD>
                            {editingPrice === p.id ? (
                              <Input
                                size="sm"
                                autoFocus
                                inputMode="numeric"
                                aria-label={`${p.name['ur-Latn']} price (Rs)`}
                                className="w-[100px]"
                                value={priceText}
                                aria-invalid={!!err}
                                onChange={(e) =>
                                  setPkgDraft((x) => ({
                                    ...x,
                                    [p.id]: { ...x[p.id], price: e.target.value },
                                  }))
                                }
                                onBlur={() => setEditingPrice(null)}
                                onKeyDown={(e) => e.key === 'Enter' && setEditingPrice(null)}
                              />
                            ) : (
                              <button
                                type="button"
                                className="rounded-[8px] px-1.5 py-1 text-left hover:bg-muted"
                                aria-label={`${p.name['ur-Latn']} price badlein`}
                                onClick={() => setEditingPrice(p.id)}
                                disabled={pending}
                              >
                                {rupees(price)}
                              </button>
                            )}
                            {err ? (
                              <span className="block text-xs font-semibold text-danger">{err}</span>
                            ) : null}
                          </TD>
                          <TD>
                            {rupees(p.payoutPerWorkerPaisa)}
                            {!p.perWorker && p.workers > 1 ? ` × ${p.workers}` : ''}
                          </TD>
                          <TD className={cn('font-bold', margin < 0 && 'text-danger')}>
                            {rupees(margin)} · {price > 0 ? Math.round((margin / price) * 100) : 0}%
                          </TD>
                          <TD>
                            <Switch
                              aria-label={`${p.name['ur-Latn']} active`}
                              checked={active}
                              disabled={pending}
                              onCheckedChange={(v) =>
                                setPkgDraft((x) => ({ ...x, [p.id]: { ...x[p.id], active: v } }))
                              }
                            />
                          </TD>
                          <TD>
                            <button
                              type="button"
                              aria-label={`${p.name['ur-Latn']} edit`}
                              className="inline-flex size-8 items-center justify-center rounded-[8px] text-muted-foreground hover:bg-muted"
                              onClick={() => setPackageDialog(p)}
                            >
                              <Pencil className="size-4" />
                            </button>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              )}
            </Panel>
          </>
        }
        aside={
          <>
            <Panel>
              <PanelHeader title="Fees & commission" />
              <div className="flex flex-col gap-4 p-5">
                {FEES.map((f) => {
                  const err = errors[`fee.${f.key}`];
                  return (
                    <label key={f.key} className="flex flex-col gap-2">
                      <span className="text-[13px] font-bold">{f.label}</span>
                      <span
                        className={cn(
                          'flex h-11 items-center gap-2 rounded-[12px] border bg-card px-3.5 focus-within:border-primary',
                          err && 'border-destructive',
                          feeDraft[f.key] !== undefined &&
                            Number(feeDraft[f.key]) * 100 !== pricing[f.key] &&
                            'border-marigold',
                        )}
                      >
                        {f.unit === 'rs' ? (
                          <span className="text-[14px] text-muted-foreground">Rs</span>
                        ) : null}
                        <input
                          inputMode="decimal"
                          aria-label={f.label}
                          className="min-w-0 flex-1 bg-transparent text-[15px] font-medium outline-none"
                          value={feeValue(f.key, f.unit)}
                          disabled={pending}
                          onChange={(e) => setFeeDraft((x) => ({ ...x, [f.key]: e.target.value }))}
                        />
                        {f.unit === 'pct' ? (
                          <span className="text-[14px] text-muted-foreground">%</span>
                        ) : null}
                      </span>
                      {err ? (
                        <span role="alert" className="text-xs font-semibold text-danger">
                          {err}
                        </span>
                      ) : f.hint ? (
                        <span className="text-[12px] leading-snug text-muted-foreground">
                          {f.hint}
                        </span>
                      ) : null}
                    </label>
                  );
                })}
                <p className="text-[12px] text-muted-foreground">
                  Fair rate aur rounding{' '}
                  <Link href="/admin/settings" className="font-bold text-primary hover:underline">
                    Settings
                  </Link>{' '}
                  mein. Naye prices sirf nayi requests pe lagte hain.
                </p>
              </div>
            </Panel>
            <Panel>
              <PanelHeader title="Area multiplier" />
              <div className="flex flex-col gap-2.5 p-5 text-[13.5px]">
                {areas === null ? (
                  <p className="text-muted-foreground">Areas dekhne ki ijazat nahi.</p>
                ) : (
                  Object.entries(
                    areas.reduce<Record<number, string[]>>((acc, a) => {
                      (acc[a.bps] ??= []).push(a.name);
                      return acc;
                    }, {}),
                  )
                    .sort(([a], [b]) => Number(b) - Number(a))
                    .map(([bps, names]) => (
                      <div key={bps} className="flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">{names.join(', ')}</span>
                        <span className="font-extrabold">{(Number(bps) / 10_000).toFixed(2)}×</span>
                      </div>
                    ))
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Raat / Itwar surcharge</span>
                  <span className="flex items-center gap-1 font-extrabold">
                    +
                    <input
                      inputMode="decimal"
                      aria-label="Raat / Itwar surcharge"
                      className={cn(
                        'h-8 w-14 rounded-[8px] border bg-card px-2 text-right font-extrabold outline-none focus:border-primary',
                        errors['fee.nightSundaySurchargeBps'] && 'border-destructive',
                      )}
                      value={
                        feeDraft.nightSundaySurchargeBps ??
                        toShown('pct', pricing.nightSundaySurchargeBps)
                      }
                      disabled={pending}
                      onChange={(e) =>
                        setFeeDraft((x) => ({ ...x, nightSundaySurchargeBps: e.target.value }))
                      }
                    />
                    %
                  </span>
                </div>
                {areas !== null ? (
                  <Link
                    href="/admin/areas"
                    className="pt-1 text-[12.5px] font-bold text-primary hover:underline"
                  >
                    Areas mein multiplier badlein →
                  </Link>
                ) : null}
              </div>
            </Panel>
          </>
        }
      />
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        pending={pending}
        title={`${changes.count} ${changes.count === 1 ? 'change' : 'changes'} publish karein?`}
        body={
          <span className="flex flex-col gap-2">
            <span>
              {changes.pkgs.length > 0 ? `${changes.pkgs.length} package · ` : ''}
              {changes.svcs.length > 0 ? `${changes.svcs.length} service · ` : ''}
              {Object.keys(changes.fees).length > 0
                ? `${Object.keys(changes.fees).length} fee`
                : ''}
            </span>
            <span>
              Sab ek saath lagenge. Pehle se bani bookings aur placements purane price pe rahengi.
            </span>
          </span>
        }
        confirmLabel="Publish"
        onConfirm={publish}
      />
      {serviceDialog ? (
        <ServiceDialog
          service={serviceDialog === 'new' ? null : serviceDialog}
          pricing={pricing}
          courses={courses}
          onClose={() => setServiceDialog(null)}
        />
      ) : null}
      {packageDialog ? (
        <PackageDialog
          pkg={packageDialog === 'new' ? null : packageDialog}
          services={services.map((s) => ({ id: s.id, name: s.name['ur-Latn'], tasks: s.tasks }))}
          onClose={() => setPackageDialog(null)}
        />
      ) : null}
    </AdminPage>
  );
}
