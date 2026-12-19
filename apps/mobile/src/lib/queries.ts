import { catalog, content, identity, type InputOf, type OutputOf } from '@masi/contracts';
import type { ApiError } from '@masi/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { distanceMeters } from './format';

/** Query keys in one place so mutations invalidate the right screens. */
export const keys = {
  config: ['app-config'] as const,
  services: (kind?: 'monthly' | 'one_time') => ['services', kind ?? 'all'] as const,
  service: (code: string) => ['service', code] as const,
  addresses: ['addresses'] as const,
  policy: (kind: string) => ['policy', kind] as const,
  deletion: ['deletion-check'] as const,
};

export type AppConfig = OutputOf<typeof identity.getAppConfig>;

export function useAppConfig() {
  return useQuery<AppConfig, ApiError>({
    queryKey: keys.config,
    queryFn: () => api.call(identity.getAppConfig),
    staleTime: 10 * 60_000,
  });
}

export function useServices(kind?: 'monthly' | 'one_time') {
  return useQuery({
    queryKey: keys.services(kind),
    queryFn: () => api.call(catalog.listServices, { input: kind ? { kind } : {} }),
    staleTime: 10 * 60_000,
  });
}

export function useService(code: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: keys.service(code),
    queryFn: () => api.call(catalog.getService, { params: { code } }),
    staleTime: 10 * 60_000,
    // Open instantly from the list while the detail loads.
    placeholderData: () =>
      client
        .getQueryData<{ items: catalog.Service[] }>(keys.services())
        ?.items.find((s) => s.code === code),
  });
}

export function useAddresses(enabled = true) {
  return useQuery({
    queryKey: keys.addresses,
    queryFn: () => api.call(identity.listAddresses),
    enabled,
  });
}

export type PolicyKind = 'customer_terms' | 'privacy' | 'worker_rules';

export function usePolicy(kind: PolicyKind) {
  return useQuery({
    queryKey: keys.policy(kind),
    queryFn: () => api.call(content.getPolicy, { params: { kind } }),
    staleTime: 60 * 60_000,
  });
}

/** Saves settings and puts the fresh `me` straight into the cache. */
export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: InputOf<typeof identity.updateSettings>) =>
      api.call(identity.updateSettings, { input }),
    onSuccess: (me) => client.setQueryData(['me', me.id], me),
  });
}

type Area = AppConfig['areas'][number];

/** The area whose centre is nearest a point (for labelling the pin before saving). */
export function nearestArea(areas: readonly Area[], point: { lat: number; lng: number }) {
  let best: { area: Area; meters: number } | null = null;
  for (const area of areas) {
    if (!area.center) continue;
    const meters = distanceMeters(area.center, point);
    if (!best || meters < best.meters) best = { area, meters };
  }
  return best && best.meters < 6_000 ? best.area : null;
}
