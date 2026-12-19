'use server';

import { catalog, type InputOf } from '@masi/contracts';
import { revalidatePath } from 'next/cache';
import { act, callApi, type ActionResult } from '@/lib/admin/api';

export type AreaForm = InputOf<typeof catalog.createArea>;

export async function saveArea(areaId: string | null, input: AreaForm): Promise<ActionResult> {
  const res = await act(() =>
    areaId
      ? callApi(catalog.updateArea, { params: { areaId }, input })
      : callApi(catalog.createArea, { input }),
  );
  if (!res.ok) return res;
  revalidatePath('/admin/areas');
  revalidatePath('/admin/services');
  return { ok: true, data: undefined };
}

export async function setAreaStatus(
  areaId: string,
  status: 'live' | 'paused' | 'coming_soon',
): Promise<ActionResult> {
  const res = await act(() =>
    callApi(catalog.updateArea, { params: { areaId }, input: { status } }),
  );
  if (!res.ok) return res;
  revalidatePath('/admin/areas');
  return { ok: true, data: undefined };
}
