'use server';

import { catalog, type InputOf } from '@masi/contracts';
import { revalidatePath } from 'next/cache';
import { act, callApi, type ActionResult } from '@/lib/admin/api';

type PublishInput = {
  packages: { id: string; pricePaisa?: number; active?: boolean }[];
  services: { id: string; active: boolean }[];
  pricing?: Record<string, number>;
};

export async function publishChanges(input: PublishInput): Promise<ActionResult> {
  const res = await act(() => callApi(catalog.publishCatalog, { input }));
  if (!res.ok) return res;
  revalidatePath('/admin/services');
  return { ok: true, data: undefined };
}

export type ServiceForm = InputOf<typeof catalog.createService>;

export async function saveService(
  serviceId: string | null,
  input: ServiceForm,
): Promise<ActionResult> {
  const res = await act(() =>
    serviceId
      ? callApi(catalog.updateService, {
          params: { serviceId },
          input: (({ code: _code, ...rest }) => rest)(input),
        })
      : callApi(catalog.createService, { input }),
  );
  if (!res.ok) return res;
  revalidatePath('/admin/services');
  return { ok: true, data: undefined };
}

export type PackageForm = InputOf<typeof catalog.createPackage>;

export async function savePackage(
  packageId: string | null,
  input: PackageForm,
): Promise<ActionResult> {
  const res = await act(() => {
    if (!packageId) return callApi(catalog.createPackage, { input });
    const { serviceId: _s, code: _c, ...rest } = input;
    return callApi(catalog.updatePackage, { params: { packageId }, input: rest });
  });
  if (!res.ok) return res;
  revalidatePath('/admin/services');
  return { ok: true, data: undefined };
}
