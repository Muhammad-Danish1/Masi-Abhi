'use server';

import { staff } from '@masi/contracts';
import { revalidatePath } from 'next/cache';
import { act, callApi, type ActionResult } from '@/lib/admin/api';

type Section = Record<string, unknown>;

/**
 * a-settings Save: business settings, plus the fair rate through the pricing
 * endpoint (its own permission). Only changed fields are sent.
 */
export async function saveSettings(
  patch: Partial<Record<'policy' | 'bench' | 'app', Section>>,
  pricing: Section | null,
): Promise<ActionResult> {
  if (Object.keys(patch).length > 0) {
    const res = await act(() => callApi(staff.updateSettings, { input: patch }));
    if (!res.ok) return res;
  }
  if (pricing && Object.keys(pricing).length > 0) {
    const res = await act(() => callApi(staff.updatePricing, { input: pricing }));
    if (!res.ok) {
      return {
        ...res,
        fieldErrors: Object.fromEntries(
          Object.entries(res.fieldErrors).map(([k, v]) => [
            k.startsWith('pricing.') ? k : `pricing.${k}`,
            v,
          ]),
        ),
      };
    }
  }
  revalidatePath('/admin/settings');
  revalidatePath('/admin/services');
  return { ok: true, data: undefined };
}
