'use client';

import type { catalog } from '@masi/contracts';
import { MapPinned, Pencil, Plus } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useState, useTransition } from 'react';
import type { z } from 'zod';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { EmptyState } from '@/components/admin/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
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
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { saveArea, setAreaStatus } from './actions';
import { areaKm2, centre, circle, parsePolygon, previewPath, type Polygon } from './geo';

type Area = z.infer<typeof catalog.area>;
type City = { code: string; name: string };

const STATUS: Record<Area['status'], { label: string; tone: 's' | 'i' | 'm' }> = {
  live: { label: 'Live', tone: 's' },
  coming_soon: { label: 'Coming soon', tone: 'i' },
  paused: { label: 'Paused', tone: 'm' },
};

export function CityPicker({ cities, value }: { cities: City[]; value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <Select value={value} onValueChange={(v) => router.replace(`${pathname}?city=${v}`)}>
      <SelectTrigger aria-label="City" className="min-w-40">
        <span>
          City: <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        {cities.map((c) => (
          <SelectItem key={c.code} value={c.code}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AddAreaButton({ cities, city }: { cities: City[]; city: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> Area add karein
      </Button>
      {open ? (
        <AreaDialog area={null} cities={cities} defaultCity={city} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

export function AreasTable({ areas, cities }: { areas: Area[]; cities: City[] }) {
  const [editing, setEditing] = useState<Area | null>(null);
  const [pausing, setPausing] = useState<Area | null>(null);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  const setStatus = (a: Area, status: Area['status']) => {
    setBusyId(a.id);
    start(async () => {
      const res = await setAreaStatus(a.id, status);
      setBusyId(null);
      setPausing(null);
      if (res.ok) toast(status === 'live' ? `${a.name} ab live` : `${a.name} paused`);
      else toast.error(res.message);
    });
  };

  if (areas.length === 0) {
    return (
      <EmptyState
        icon={MapPinned}
        title="Is city mein abhi koi area nahi"
        body="Area add karein — status 'Coming soon' rakhein to log waitlist join kar sakte hain."
      />
    );
  }

  return (
    <>
      <Table>
        <THead>
          <TR>
            <TH>Area</TH>
            <TH>Status</TH>
            <TH>Masiyan</TH>
            <TH>Active placements</TH>
            <TH>Saved addresses</TH>
            <TH>Price ×</TH>
            <TH>Instant</TH>
            <TH>Live</TH>
            <TH className="w-10">
              <span className="sr-only">Edit</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {areas.map((a) => {
            const status = STATUS[a.status];
            return (
              <TR key={a.id} data-testid={`area-${a.slug}`}>
                <TD className="font-bold">
                  {a.name}
                  {a.boundary ? null : (
                    <Badge tone="a" className="ml-2">
                      Hadood nahi
                    </Badge>
                  )}
                </TD>
                <TD>
                  <Badge tone={a.status === 'live' && a.workerCount === 0 ? 'd' : status.tone}>
                    {a.status === 'live' && a.workerCount === 0 ? 'Short supply' : status.label}
                  </Badge>
                </TD>
                <TD>{a.workerCount}</TD>
                <TD>{a.activePlacements || '—'}</TD>
                <TD>{a.addressCount}</TD>
                <TD>{(a.priceMultiplierBps / 10_000).toFixed(2)}×</TD>
                <TD>{a.instantEnabled ? 'On' : 'Off'}</TD>
                <TD>
                  <Switch
                    aria-label={`${a.name} live`}
                    checked={a.status === 'live'}
                    disabled={pending && busyId === a.id}
                    onCheckedChange={(v) => (v ? setStatus(a, 'live') : setPausing(a))}
                  />
                </TD>
                <TD>
                  <button
                    type="button"
                    aria-label={`${a.name} edit`}
                    className="inline-flex size-8 items-center justify-center rounded-[8px] text-muted-foreground hover:bg-muted"
                    onClick={() => setEditing(a)}
                  >
                    <Pencil className="size-4" />
                  </button>
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
      {editing ? (
        <AreaDialog
          area={editing}
          cities={cities}
          defaultCity={editing.city}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={pausing !== null}
        onOpenChange={(v) => !v && setPausing(null)}
        pending={pending}
        title={`${pausing?.name ?? ''} pause karein?`}
        body={`Is area mein nayi hiring requests aur bookings band ho jayengi. Pehle se chalti placements (${pausing?.activePlacements ?? 0}) par asar nahi hoga.`}
        tone="destructive"
        confirmLabel="Pause karein"
        onConfirm={() => pausing && setStatus(pausing, 'paused')}
      />
    </>
  );
}

function AreaDialog({
  area,
  cities,
  defaultCity,
  onClose,
}: {
  area: Area | null;
  cities: City[];
  defaultCity: string;
  onClose: () => void;
}) {
  const start0 = area?.boundary ? centre(area.boundary as Polygon) : null;
  const [name, setName] = useState(area?.name ?? '');
  const [city, setCity] = useState(area?.city ?? defaultCity);
  const [status, setStatus] = useState<Area['status']>(area?.status ?? 'coming_soon');
  const [multiplier, setMultiplier] = useState(
    ((area?.priceMultiplierBps ?? 10_000) / 10_000).toFixed(2),
  );
  const [waitlist, setWaitlist] = useState(area?.waitlistEnabled ?? true);
  const [instant, setInstant] = useState(area?.instantEnabled ?? true);
  const [boundary, setBoundary] = useState<Polygon | null>(
    (area?.boundary as Polygon | null) ?? null,
  );
  const [geoText, setGeoText] = useState(area?.boundary ? JSON.stringify(area.boundary) : '');
  const [lat, setLat] = useState(start0 ? String(start0.lat) : '');
  const [lng, setLng] = useState(start0 ? String(start0.lng) : '');
  const [radius, setRadius] = useState('1.5');
  const [mode, setMode] = useState<'circle' | 'geojson'>('circle');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startSave] = useTransition();

  const draw = () => {
    const la = Number(lat);
    const ln = Number(lng);
    const r = Number(radius);
    const e: Record<string, string> = {};
    if (!lat.trim() || !(Math.abs(la) <= 90)) e.lat = 'Latitude (jaise 31.4697)';
    if (!lng.trim() || !(Math.abs(ln) <= 180)) e.lng = 'Longitude (jaise 74.2728)';
    if (!(r >= 0.2 && r <= 15)) e.radius = '0.2 se 15 km';
    setErrors((x) => ({
      ...x,
      lat: e.lat ?? '',
      lng: e.lng ?? '',
      radius: e.radius ?? '',
      boundary: '',
    }));
    if (Object.keys(e).length > 0) return;
    const p = circle(la, ln, r);
    setBoundary(p);
    setGeoText(JSON.stringify(p));
  };

  const applyGeo = (text: string) => {
    setGeoText(text);
    if (!text.trim()) {
      setBoundary(null);
      setErrors((x) => ({ ...x, boundary: '' }));
      return;
    }
    const parsed = parsePolygon(text);
    if (parsed.ok) {
      setBoundary(parsed.polygon);
      setErrors((x) => ({ ...x, boundary: '' }));
    } else setErrors((x) => ({ ...x, boundary: parsed.error }));
  };

  const submit = () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Area ka naam likhein';
    const m = Number(multiplier);
    if (!(m >= 0.5 && m <= 3)) e.priceMultiplierBps = '0.50 se 3.00';
    if (status === 'live' && !boundary) e.boundary = 'Live area ki hadood zaroori hain';
    if (errors.boundary) e.boundary = errors.boundary;
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length > 0) return;
    startSave(async () => {
      const res = await saveArea(area?.id ?? null, {
        name: name.trim(),
        city,
        status,
        boundary,
        priceMultiplierBps: Math.round(m * 10_000),
        instantEnabled: instant,
        waitlistEnabled: waitlist,
      });
      if (res.ok) {
        toast(area ? 'Area save ho gaya' : 'Naya area ban gaya');
        onClose();
      } else {
        setErrors(res.fieldErrors);
        setFormError(res.message);
      }
    });
  };

  const points = boundary ? (boundary.coordinates[0]?.length ?? 1) - 1 : 0;

  return (
    <Dialog.Root open onOpenChange={(v) => !v && !pending && onClose()}>
      <DialogContent wide>
        <DialogHeader
          title={area ? `Area · ${area.name}` : 'Naya area'}
          description="Hadood banayein — saved addresses khud is area mein aa jayenge"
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
            <Field label="Area naam" htmlFor="area-name" error={errors.name}>
              <Input
                id="area-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={pending}
                aria-invalid={!!errors.name}
              />
            </Field>
            <Field label="City">
              <Select value={city} onValueChange={setCity} disabled={pending}>
                <SelectTrigger size="lg" aria-label="City">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cities.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="relative h-[220px] overflow-hidden rounded-[16px] bg-[#F1E1CB]">
            <span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-bold">
              {boundary
                ? `${points} points · ${areaKm2(boundary).toFixed(1)} km²`
                : 'Hadood abhi nahi'}
            </span>
            {boundary ? (
              <svg
                viewBox="0 0 560 220"
                className="size-full"
                aria-label="Area boundary preview"
                role="img"
              >
                <path
                  d={previewPath(boundary, 560, 220, 28)}
                  fill="#C9CAB4"
                  stroke="#0E5A52"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                />
              </svg>
            ) : (
              <div className="flex size-full items-center justify-center text-[13px] font-semibold text-[#7A6A52]">
                Neeche centre aur radius se hadood banayein
              </div>
            )}
          </div>

          <div className="flex gap-2" role="tablist" aria-label="Hadood kaise">
            {(
              [
                ['circle', 'Centre + radius'],
                ['geojson', 'GeoJSON paste'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={mode === k}
                onClick={() => setMode(k)}
                className={cn(
                  'h-8 rounded-full border px-3 text-[12.5px] font-bold',
                  mode === k ? 'border-primary bg-primary text-white' : 'bg-card hover:bg-muted',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'circle' ? (
            <div className="grid grid-cols-[1fr_1fr_120px_auto] items-end gap-3 max-md:grid-cols-1">
              <Field label="Centre latitude" htmlFor="area-lat" error={errors.lat || undefined}>
                <Input
                  id="area-lat"
                  size="sm"
                  inputMode="decimal"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  disabled={pending}
                />
              </Field>
              <Field label="Centre longitude" htmlFor="area-lng" error={errors.lng || undefined}>
                <Input
                  id="area-lng"
                  size="sm"
                  inputMode="decimal"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  disabled={pending}
                />
              </Field>
              <Field label="Radius (km)" htmlFor="area-radius" error={errors.radius || undefined}>
                <Input
                  id="area-radius"
                  size="sm"
                  inputMode="decimal"
                  value={radius}
                  onChange={(e) => setRadius(e.target.value)}
                  disabled={pending}
                />
              </Field>
              <Button variant="soft" size="sm" onClick={draw} disabled={pending}>
                Hadood banayein
              </Button>
            </div>
          ) : (
            <Field
              label="Boundary (GeoJSON Polygon, [lng, lat])"
              htmlFor="area-geo"
              error={errors.boundary || undefined}
            >
              <Textarea
                id="area-geo"
                rows={4}
                className="font-mono text-[12px]"
                value={geoText}
                onChange={(e) => applyGeo(e.target.value)}
                disabled={pending}
                placeholder='{"type":"Polygon","coordinates":[[[74.27,31.46],…]]}'
              />
            </Field>
          )}
          {mode === 'circle' && errors.boundary ? (
            <p role="alert" className="text-xs font-semibold text-danger">
              {errors.boundary}
            </p>
          ) : null}

          <div className="grid grid-cols-4 gap-3 max-md:grid-cols-2">
            <Field label="Price ×" htmlFor="area-mult" error={errors.priceMultiplierBps}>
              <Input
                id="area-mult"
                size="sm"
                inputMode="decimal"
                value={multiplier}
                onChange={(e) => setMultiplier(e.target.value)}
                disabled={pending}
              />
            </Field>
            <Field label="Status">
              <Select
                value={status}
                onValueChange={(v) => setStatus(v as Area['status'])}
                disabled={pending}
              >
                <SelectTrigger aria-label="Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="coming_soon">Coming soon</SelectItem>
                  <SelectItem value="live">Live</SelectItem>
                  <SelectItem value="paused">Paused</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <label className="flex flex-col gap-2">
              <span className="text-[13px] font-bold">Waitlist</span>
              <span className="flex h-10 items-center">
                <Switch
                  checked={waitlist}
                  onCheckedChange={setWaitlist}
                  aria-label="Waitlist"
                  disabled={pending}
                />
              </span>
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-[13px] font-bold">Instant booking</span>
              <span className="flex h-10 items-center">
                <Switch
                  checked={instant}
                  onCheckedChange={setInstant}
                  aria-label="Instant booking"
                  disabled={pending}
                />
              </span>
            </label>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={pending} onClick={submit}>
            {pending ? 'Save ho raha hai…' : 'Area save karein'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog.Root>
  );
}
