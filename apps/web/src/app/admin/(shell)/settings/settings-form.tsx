'use client';

import type { Settings } from '@masi/core';
import {
  CreditCard,
  HardDrive,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { AdminPage } from '@/components/admin/page';
import { Panel, PanelHeader } from '@/components/admin/panel';
import { ErrorPanel } from '@/components/admin/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { saveSettings } from './actions';

type Integration = { key: string; mode: 'live' | 'fake' | 'local' };

/** The editable fields, as `section.key` → the value in the form's units. */
type Draft = Record<string, string | boolean>;

const NUMBER_FIELDS: {
  path: string;
  label: string;
  sub: string;
  /** Stored unit → shown unit (rupees for paisa). */
  scale?: number;
  min?: number;
  pricing?: boolean;
}[] = [
  {
    path: 'policy.minWorkerAge',
    label: 'Worker ki kam az kam umar',
    sub: 'Is se kam pe registration auto-block',
    min: 16,
  },
  {
    path: 'policy.replacementGuaranteeDays',
    label: 'Replacement guarantee',
    sub: 'Placement ke baad din',
    min: 0,
  },
  { path: 'policy.replacementSlaHours', label: 'Replacement SLA', sub: 'Ghante', min: 1 },
  {
    path: 'policy.freeCancellationHours',
    label: 'Free cancellation window',
    sub: 'Booking se pehle ghante',
    min: 0,
  },
  {
    path: 'pricing.fairRatePerHourPaisa',
    label: 'Fair rate',
    sub: 'Rs / ghanta · Punjab minimum wage se',
    scale: 100,
    min: 1,
    pricing: true,
  },
  { path: 'policy.shortlistSlaHours', label: 'Shortlist SLA', sub: 'Ghante · 3 masiyan', min: 1 },
];

const MORE_FIELDS: typeof NUMBER_FIELDS = [
  {
    path: 'policy.shortlistDelayHours',
    label: 'Shortlist late hone pe alert',
    sub: 'Ghante baad customer ko update',
    min: 1,
  },
  {
    path: 'policy.policeRegistrationDays',
    label: 'Police indraj ki muddat',
    sub: 'Placement ke baad din',
    min: 1,
  },
  {
    path: 'policy.faceMatchMinScore',
    label: 'Face match kam az kam score',
    sub: '0–100 · check-in selfie',
    min: 0,
  },
  {
    path: 'policy.checkInRadiusMeters',
    label: 'Check-in radius',
    sub: 'Meter · ghar se fasla',
    min: 10,
  },
  {
    path: 'policy.lateAfterMinutes',
    label: 'Late kab',
    sub: 'Shift shuru hone ke baad minute',
    min: 1,
  },
  {
    path: 'policy.noShowAfterMinutes',
    label: 'No-show kab',
    sub: 'Shift shuru hone ke baad minute',
    min: 1,
  },
];

const LOCKED_RULES = [
  { label: 'Live-in ke liye police certificate lazmi', sub: 'Bachay / live-in = Level 3' },
  { label: 'Har placement pe police indraj', sub: 'Lahore Police maid registration' },
  { label: 'Masi se koi fees nahi', sub: 'Police certificate aur kiraya Masi Abhi deta hai' },
];

const INTEGRATION_INFO: Record<string, { name: string; sub: string; icon: LucideIcon }> = {
  payments: {
    name: 'JazzCash / Easypaisa',
    sub: 'Customer payments, wallet top-up',
    icon: CreditCard,
  },
  payouts: { name: 'Wallet payouts', sub: 'Masiyon ki payouts', icon: Wallet },
  identity: { name: 'NADRA Verisys', sub: 'CNIC verification', icon: ShieldCheck },
  messaging: {
    name: 'SMS / WhatsApp Business API',
    sub: 'OTP, templates, email',
    icon: MessageSquare,
  },
  calls: { name: 'Number masking (calls)', sub: 'Virtual numbers pool', icon: Phone },
  maps: { name: 'Maps', sub: 'Location, ETA, geofence', icon: MapPin },
  push: { name: 'Push notifications', sub: 'Expo / FCM', icon: Smartphone },
  storage: { name: 'File storage', sub: 'CNIC, photos, documents', icon: HardDrive },
};

const MODE: Record<Integration['mode'], { label: string; tone: 's' | 'a' | 'i' }> = {
  live: { label: 'Connected', tone: 's' },
  fake: { label: 'Setup baqi', tone: 'a' },
  local: { label: 'Local disk', tone: 'i' },
};

function read(settings: Settings, path: string): unknown {
  const [section, key] = path.split('.') as [keyof Settings, string];
  return (settings[section] as Record<string, unknown>)[key];
}

function initialDraft(settings: Settings): Draft {
  const d: Draft = {};
  for (const f of [...NUMBER_FIELDS, ...MORE_FIELDS])
    d[f.path] = String(Number(read(settings, f.path)) / (f.scale ?? 1));
  d['bench.ratio'] =
    `${settings.bench.placementsPerBenchMin}-${settings.bench.placementsPerBenchMax}`;
  d['policy.customerCnicForMonthly'] = settings.policy.customerCnicForMonthly;
  d['app.minVersion'] = settings.app.minVersion;
  d['app.maintenance'] = settings.app.maintenance;
  d['app.customerHelpline'] = settings.app.customerHelpline;
  d['app.workerHelpline'] = settings.app.workerHelpline;
  d['app.safetyHelpline'] = settings.app.safetyHelpline;
  d['app.supportHours'] = settings.app.supportHours;
  return d;
}

/** Turns the edited draft into API patches; returns errors for anything unparseable. */
function buildPatch(draft: Draft, base: Draft) {
  const errors: Record<string, string> = {};
  const patch: Partial<Record<'policy' | 'bench' | 'app', Record<string, unknown>>> = {};
  const pricing: Record<string, unknown> = {};
  const put = (path: string, value: unknown) => {
    const [section, key] = path.split('.') as [string, string];
    if (section === 'pricing') pricing[key] = value;
    else ((patch[section as 'policy'] ??= {}) as Record<string, unknown>)[key] = value;
  };
  for (const f of [...NUMBER_FIELDS, ...MORE_FIELDS]) {
    if (draft[f.path] === base[f.path]) continue;
    const n = Number(String(draft[f.path]).trim());
    if (!Number.isFinite(n) || String(draft[f.path]).trim() === '')
      errors[f.path] = 'Number likhein';
    else if (f.min !== undefined && n < f.min) errors[f.path] = `Kam az kam ${f.min}`;
    else put(f.path, Math.round(n * (f.scale ?? 1)));
  }
  if (draft['bench.ratio'] !== base['bench.ratio']) {
    const m = /^\s*(\d+)\s*[-–]\s*(\d+)\s*$/.exec(String(draft['bench.ratio']));
    if (!m || Number(m[1]) < 1 || Number(m[1]) > Number(m[2])) errors['bench.ratio'] = 'Jaise 8-10';
    else {
      put('bench.placementsPerBenchMin', Number(m[1]));
      put('bench.placementsPerBenchMax', Number(m[2]));
    }
  }
  if (
    draft['app.minVersion'] !== base['app.minVersion'] &&
    !/^\d+\.\d+\.\d+$/.test(String(draft['app.minVersion']).trim())
  ) {
    errors['app.minVersion'] = 'Jaise 1.2.0';
  }
  for (const path of [
    'policy.customerCnicForMonthly',
    'app.minVersion',
    'app.maintenance',
    'app.customerHelpline',
    'app.workerHelpline',
    'app.safetyHelpline',
    'app.supportHours',
  ]) {
    if (errors[path] || draft[path] === base[path]) continue;
    const v = draft[path];
    if (typeof v === 'string' && !v.trim()) errors[path] = 'Khaali nahi chhor sakte';
    else put(path, typeof v === 'string' ? v.trim() : v);
  }
  return { errors, patch, pricing };
}

function Row({
  label,
  sub,
  children,
  error,
}: {
  label: string;
  sub?: string;
  children: React.ReactNode;
  error?: string;
}) {
  return (
    <div className="flex items-center gap-4 border-b border-line-2 px-4 py-3 last:border-b-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13.5px] font-bold">{label}</span>
        {sub ? <span className="text-[12px] text-muted-foreground">{sub}</span> : null}
        {error ? (
          <span role="alert" className="text-xs font-semibold text-danger">
            {error}
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function SettingsForm({
  settings,
  integrations,
  integrationsError,
  canEditPricing,
}: {
  settings: Settings;
  integrations: Integration[] | null;
  integrationsError: string | null;
  canEditPricing: boolean;
}) {
  const base = useMemo(() => initialDraft(settings), [settings]);
  const [draft, setDraft] = useState<Draft>(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmMaintenance, setConfirmMaintenance] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [pending, start] = useTransition();
  const dirty = Object.keys(base).some((k) => base[k] !== draft[k]);

  const set = (path: string, value: string | boolean) => setDraft((d) => ({ ...d, [path]: value }));

  const save = () => {
    const { errors: e, patch, pricing } = buildPatch(draft, base);
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length > 0) {
      setFormError('Kuch fields theek karein.');
      return;
    }
    start(async () => {
      const res = await saveSettings(patch, Object.keys(pricing).length ? pricing : null);
      if (res.ok) toast('Settings save ho gayin');
      else {
        setErrors(res.fieldErrors);
        setFormError(res.message);
      }
    });
  };

  const numberInput = (f: (typeof NUMBER_FIELDS)[number]) => (
    <Row key={f.path} label={f.label} sub={f.sub} error={errors[f.path]}>
      <Input
        size="sm"
        inputMode="numeric"
        aria-label={f.label}
        className="w-[90px] text-center"
        value={String(draft[f.path])}
        disabled={pending || (f.pricing && !canEditPricing)}
        title={f.pricing && !canEditPricing ? 'Pricing badalne ki ijazat nahi' : undefined}
        aria-invalid={!!errors[f.path]}
        onChange={(e) => set(f.path, e.target.value)}
      />
    </Row>
  );

  return (
    <AdminPage
      crumb="Admin"
      title="Settings"
      actions={
        <>
          {dirty ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                setDraft(base);
                setErrors({});
                setFormError(null);
              }}
            >
              Discard
            </Button>
          ) : null}
          <Button disabled={!dirty || pending} onClick={save}>
            {pending ? 'Save ho raha hai…' : 'Save'}
          </Button>
        </>
      }
    >
      {formError ? <ErrorPanel message={formError} /> : null}
      <div className="grid grid-cols-2 items-start gap-6 max-xl:grid-cols-1">
        <Panel>
          <PanelHeader title="Policies" />
          {NUMBER_FIELDS.map(numberInput)}
          <Row
            label="Bench ratio"
            sub="Har itne placements pe 1 standby masi"
            error={errors['bench.ratio']}
          >
            <Input
              size="sm"
              aria-label="Bench ratio"
              className="w-[90px] text-center"
              value={String(draft['bench.ratio'])}
              disabled={pending}
              aria-invalid={!!errors['bench.ratio']}
              onChange={(e) => set('bench.ratio', e.target.value)}
            />
          </Row>
          {LOCKED_RULES.map((r) => (
            <Row key={r.label} label={r.label} sub={r.sub}>
              <span
                className="inline-flex items-center gap-1.5 text-[12px] font-bold text-muted-foreground"
                title="Masi Abhi ka bunyadi usool — badla nahi ja sakta"
              >
                <Lock className="size-3.5" /> Hamesha on
              </span>
            </Row>
          ))}
          <Row label="Monthly hiring ke liye customer CNIC lazmi">
            <Switch
              aria-label="Monthly hiring ke liye customer CNIC lazmi"
              checked={draft['policy.customerCnicForMonthly'] === true}
              disabled={pending}
              onCheckedChange={(v) => set('policy.customerCnicForMonthly', v)}
            />
          </Row>
          <button
            type="button"
            className="w-full border-t border-line-2 px-4 py-3 text-left text-[13px] font-bold text-primary hover:bg-muted/40"
            aria-expanded={showMore}
            onClick={() => setShowMore((v) => !v)}
          >
            {showMore ? 'Kam dikhayein' : 'Attendance aur verification ki policies'}
          </button>
          {showMore ? MORE_FIELDS.map(numberInput) : null}
        </Panel>

        <Panel>
          <PanelHeader
            title="Integrations"
            description="Kaunsa vendor asal hai aur kaun abhi stand-in pe chal raha hai."
          />
          {integrationsError !== null ? (
            <div className="p-5">
              <ErrorPanel message={integrationsError} />
            </div>
          ) : (
            (integrations ?? []).map((it) => {
              const info = INTEGRATION_INFO[it.key] ?? { name: it.key, sub: '', icon: HardDrive };
              const mode = MODE[it.mode];
              return (
                <div
                  key={it.key}
                  className="flex items-center gap-3 border-b border-line-2 px-4 py-3 last:border-b-0"
                >
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-primary-soft text-primary">
                    <info.icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[13.5px] font-bold">{info.name}</span>
                    <span className="text-[12px] text-muted-foreground">{info.sub}</span>
                  </span>
                  <Badge tone={mode.tone}>{mode.label}</Badge>
                </div>
              );
            })
          )}
        </Panel>

        <Panel>
          <PanelHeader title="App" />
          <Row label="Languages" sub="Roman Urdu (default), English, اردو">
            <span className="text-[12px] font-bold text-muted-foreground">3 languages</span>
          </Row>
          <Row
            label="Minimum app version"
            sub="Purani app pe update lazmi"
            error={errors['app.minVersion']}
          >
            <Input
              size="sm"
              aria-label="Minimum app version"
              className="w-[110px] text-center"
              value={String(draft['app.minVersion'])}
              disabled={pending}
              aria-invalid={!!errors['app.minVersion']}
              onChange={(e) => set('app.minVersion', e.target.value)}
            />
          </Row>
          <Row label="Maintenance mode" sub="Users ko notice dikhega — app istemal nahi hogi">
            <Switch
              aria-label="Maintenance mode"
              checked={draft['app.maintenance'] === true}
              disabled={pending}
              onCheckedChange={(v) =>
                v ? setConfirmMaintenance(true) : set('app.maintenance', false)
              }
            />
          </Row>
        </Panel>

        <Panel>
          <PanelHeader
            title="Helplines"
            description="Apps mein help aur SOS screens pe yehi numbers dikhte hain."
          />
          {(
            [
              ['app.customerHelpline', 'Customer helpline'],
              ['app.workerHelpline', 'Worker helpline (muft)'],
              ['app.safetyHelpline', 'Safety team (24/7)'],
              ['app.supportHours', 'Support ke auqaat'],
            ] as const
          ).map(([path, label]) => (
            <Row key={path} label={label} error={errors[path]}>
              <Input
                size="sm"
                aria-label={label}
                className={cn('w-[170px] text-right font-bold')}
                value={String(draft[path])}
                disabled={pending}
                aria-invalid={!!errors[path]}
                onChange={(e) => set(path, e.target.value)}
              />
            </Row>
          ))}
        </Panel>
      </div>
      <ConfirmDialog
        open={confirmMaintenance}
        onOpenChange={setConfirmMaintenance}
        title="Maintenance mode on karein?"
        body="Save karte hi customers aur masiyon ki app mein maintenance notice aa jayega aur woh app istemal nahi kar sakenge. SOS aur helpline phir bhi dikhenge."
        tone="destructive"
        confirmLabel="Haan, on karein"
        onConfirm={() => {
          set('app.maintenance', true);
          setConfirmMaintenance(false);
        }}
      />
    </AdminPage>
  );
}
