import type { ApiError } from '@masi/api-client';
import { catalog, identity } from '@masi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { squareAround } from '../../test/factories';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let admin: { id: string };
beforeAll(async () => {
  h = await createHarness();
  admin = await h.factories.staff('super_admin');
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

const text = (en: string) => ({ 'ur-Latn': en, en, ur: en });

describe('catalog', () => {
  it('publishes active services and packages without payouts', async () => {
    const api = h.as(admin.id);
    const cleaning = await api.call(catalog.createService, {
      input: {
        code: 'safai',
        name: text('Cleaning'),
        summary: text('Jharu, pocha, dusting'),
        icon: 'sparkles',
        tasks: ['jharu_pocha', 'dusting', 'washroom'],
        offersMonthly: true,
        offersOneTime: true,
        hourlyRatePaisa: 60_000,
        trialFeePaisa: 150_000,
        sort: 1,
      },
    });
    const pkg = await api.call(catalog.createPackage, {
      input: {
        serviceId: cleaning.id,
        code: 'poora_ghar',
        name: text('Whole house'),
        description: text('4 hours, 2 masis'),
        durationMinutes: 240,
        workers: 2,
        pricePaisa: 650_000,
        payoutPerWorkerPaisa: 280_000,
        tasks: ['jharu_pocha', 'dusting', 'washroom', 'bartan'],
      },
    });
    await api.call(catalog.createPackage, {
      input: {
        serviceId: cleaning.id,
        code: 'old_package',
        name: text('Old'),
        description: text('Retired'),
        durationMinutes: 60,
        pricePaisa: 100_000,
        payoutPerWorkerPaisa: 80_000,
        active: false,
      },
    });
    await api.call(catalog.createService, {
      input: {
        code: 'khana',
        name: text('Cooking'),
        summary: text('Cook'),
        icon: 'chef-hat',
        offersMonthly: true,
        active: false,
      },
    });

    const { items } = await h.as(null).call(catalog.listServices);
    expect(items.map((s) => s.code)).toEqual(['safai']);
    expect(items[0]?.packages.map((p) => p.code)).toEqual(['poora_ghar']);
    expect(items[0]?.packages[0]).not.toHaveProperty('payoutPerWorkerPaisa');

    const detail = await h.as(null).call(catalog.getService, { params: { code: 'safai' } });
    expect(detail.packages[0]?.id).toBe(pkg.id);
    expect(
      (await h.as(null).call(catalog.listServices, { input: { kind: 'one_time' } })).items,
    ).toHaveLength(1);

    const adminView = await api.call(catalog.getAdminCatalog);
    expect(adminView.items.find((s) => s.code === 'safai')?.packages).toHaveLength(2);
  });

  it('rejects duplicate codes and packages paying more than they earn', async () => {
    const api = h.as(admin.id);
    const svc = await api.call(catalog.createService, {
      input: {
        code: 'bartan',
        name: text('Dishes'),
        summary: text('Dishes'),
        icon: 'utensils',
        offersOneTime: true,
      },
    });
    const dup = await rejection(
      api.call(catalog.createService, {
        input: { code: 'bartan', name: text('X'), summary: text('X'), icon: 'x' },
      }),
    );
    expect(dup.reason).toBe('service.code_taken');

    const loss = await rejection(
      api.call(catalog.createPackage, {
        input: {
          serviceId: svc.id,
          code: 'loss',
          name: text('Loss'),
          description: text('Loss'),
          durationMinutes: 120,
          workers: 2,
          pricePaisa: 300_000,
          payoutPerWorkerPaisa: 200_000,
        },
      }),
    );
    expect(loss.reason).toBe('package.payout_exceeds_price');

    const updated = await api.call(catalog.updateService, {
      params: { serviceId: svc.id },
      input: { monthlyAddonPaisa: { partTime: 0, fullDay: 100_000, liveIn: 100_000 }, minLevel: 2 },
    });
    expect(updated).toMatchObject({ minLevel: 2, monthlyAddonPaisa: { fullDay: 100_000 } });
  });
});

describe('areas', () => {
  it('creates areas with boundaries and re-assigns saved addresses', async () => {
    const customer = await h.factories.customer();
    const address = await h.as(customer.id).call(identity.addAddress, {
      input: { line1: 'House 5, Block C', areaText: 'Model Town', lat: 31.483, lng: 74.325 },
    });
    expect(address.area).toBeNull();

    const api = h.as(admin.id);
    const area = await api.call(catalog.createArea, {
      input: { name: 'Model Town', status: 'coming_soon', boundary: squareAround(31.483, 74.325) },
    });
    expect(area).toMatchObject({
      slug: 'model-town',
      addressCount: 1,
      boundary: { type: 'Polygon' },
    });

    let [mine] = (await h.as(customer.id).call(identity.listAddresses)).items;
    expect(mine).toMatchObject({ area: { id: area.id, status: 'coming_soon' }, served: false });

    await api.call(catalog.updateArea, {
      params: { areaId: area.id },
      input: { status: 'live', priceMultiplierBps: 11_000 },
    });
    [mine] = (await h.as(customer.id).call(identity.listAddresses)).items;
    expect(mine?.served).toBe(true);

    const shrunk = await api.call(catalog.updateArea, {
      params: { areaId: area.id },
      input: { boundary: squareAround(31.6, 74.4, 0.01) },
    });
    expect(shrunk.addressCount).toBe(0);

    const { items } = await api.call(catalog.listAreas);
    expect(items.find((a) => a.id === area.id)?.priceMultiplierBps).toBe(11_000);

    const logs = await h.ctx.db.query.auditLogs.findMany({
      where: (t, { eq }) => eq(t.entityId, area.id),
    });
    expect(logs.map((l) => l.action).sort()).toEqual([
      'area.created',
      'area.updated',
      'area.updated',
    ]);
  });
});
