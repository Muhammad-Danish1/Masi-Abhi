import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, resolveSettings } from './settings';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from './permissions';

describe('settings', () => {
  it('fills every section with design defaults', () => {
    expect(DEFAULT_SETTINGS.pricing.fairRatePerHourPaisa).toBe(19_200);
    expect(DEFAULT_SETTINGS.worker.duesLimitPaisa).toBe(150_000);
    expect(DEFAULT_SETTINGS.policy.replacementGuaranteeDays).toBe(90);
  });

  it('merges stored values over defaults', () => {
    const settings = resolveSettings({ pricing: { placementFeeBps: 4_000 } });
    expect(settings.pricing.placementFeeBps).toBe(4_000);
    expect(settings.pricing.fairRatePerHourPaisa).toBe(19_200);
  });

  it('falls back to defaults for a section that no longer validates', () => {
    const settings = resolveSettings({ pricing: { placementFeeBps: -1 }, worker: 'junk' });
    expect(settings.pricing).toEqual(DEFAULT_SETTINGS.pricing);
    expect(settings.worker).toEqual(DEFAULT_SETTINGS.worker);
  });
});

describe('default role permissions', () => {
  it('gives super admins everything and keeps others to known permissions', () => {
    expect(new Set(DEFAULT_ROLE_PERMISSIONS.super_admin)).toEqual(new Set(PERMISSIONS));
    for (const list of Object.values(DEFAULT_ROLE_PERMISSIONS)) {
      for (const p of list) expect(PERMISSIONS).toContain(p);
    }
  });

  it('keeps operations managers away from staff, settings and money approvals', () => {
    const ops = DEFAULT_ROLE_PERMISSIONS.operations_manager;
    for (const p of [
      'staff.manage',
      'settings.manage',
      'pricing.manage',
      'payouts.approve',
    ] as const) {
      expect(ops).not.toContain(p);
    }
  });
});
