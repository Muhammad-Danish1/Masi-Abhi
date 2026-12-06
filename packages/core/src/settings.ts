import { z } from 'zod';

const paisa = z.int().min(0);
const bps = z.int().min(0).max(10_000);

/**
 * Business settings editable in the admin (a-settings, a-services fees).
 * Stored as one JSON document per top-level key; anything missing falls back
 * to these defaults, so new settings never need a data migration.
 */
export const settingsSchema = z.object({
  policy: z
    .object({
      minWorkerAge: z.int().min(16).default(18),
      replacementGuaranteeDays: z.int().min(0).default(90),
      replacementSlaHours: z.int().min(1).default(48),
      shortlistSlaHours: z.int().min(1).default(24),
      shortlistDelayHours: z.int().min(1).default(48),
      freeCancellationHours: z.int().min(0).default(12),
      customerCnicForMonthly: z.boolean().default(true),
      policeRegistrationDays: z.int().min(1).default(3),
      faceMatchMinScore: z.int().min(0).max(100).default(80),
      checkInRadiusMeters: z.int().min(10).default(40),
      lateAfterMinutes: z.int().min(1).default(15),
      noShowAfterMinutes: z.int().min(1).default(30),
    })
    .prefault({}),
  pricing: z
    .object({
      fairRatePerHourPaisa: paisa.default(19_200),
      salaryRoundingPaisa: paisa.default(50_000),
      placementFeeBps: bps.default(5_000),
      bringOwnFeePaisa: paisa.default(150_000),
      oneTimeCommissionBps: bps.default(1_500),
      platformFeeOneTimePaisa: paisa.default(15_000),
      platformFeeTrialPaisa: paisa.default(20_000),
      lateCancellationFeePaisa: paisa.default(30_000),
      lateCancellationWorkerShareBps: bps.default(5_000),
      nightSundaySurchargeBps: bps.default(1_500),
      extensionPerHourPaisa: paisa.default(60_000),
      substitutePayPerHourPaisa: paisa.default(27_000),
    })
    .prefault({}),
  worker: z
    .object({
      duesLimitPaisa: paisa.default(150_000),
      advanceMaxPaisa: paisa.default(500_000),
      payoutAutoApproveMaxPaisa: paisa.default(500_000),
      payoutMinPaisa: paisa.default(50_000),
      attendanceBonusPaisa: paisa.default(100_000),
      centerFarePaisa: paisa.default(30_000),
      policeCertificateFeePaisa: paisa.default(50_000),
    })
    .prefault({}),
  wallet: z
    .object({
      topupMinPaisa: paisa.default(10_000),
      topupMaxPaisa: paisa.default(5_000_000),
      /** Manual adjustments above this need `wallet.adjust_large`. */
      adjustmentApprovalAbovePaisa: paisa.default(100_000),
    })
    .prefault({}),
  bench: z
    .object({
      standbyPayPaisa: paisa.default(30_000),
      placementsPerBenchMin: z.int().min(1).default(8),
      placementsPerBenchMax: z.int().min(1).default(10),
      declinesAllowedPerMonth: z.int().min(0).default(2),
      responseMinutes: z.int().min(1).default(15),
    })
    .prefault({}),
  agreement: z
    .object({
      paidLeavesPerMonth: z.int().min(0).default(2),
      eidLeaves: z.int().min(0).default(3),
      noticeDays: z.int().min(0).default(7),
      payWindowStartDay: z.int().min(1).max(28).default(1),
      payWindowEndDay: z.int().min(1).max(28).default(5),
    })
    .prefault({}),
  dispatch: z
    .object({
      auto: z.boolean().default(true),
      offerTtlInstantSeconds: z.int().min(10).default(45),
      offerTtlScheduledSeconds: z.int().min(10).default(120),
      batchSize: z.int().min(1).default(3),
      instantStartMinute: z
        .int()
        .min(0)
        .default(8 * 60),
      instantEndMinute: z
        .int()
        .min(0)
        .default(20 * 60),
    })
    .prefault({}),
  referral: z
    .object({
      customerReferrerPaisa: paisa.default(50_000),
      customerRefereePaisa: paisa.default(50_000),
      saheliReferrerPaisa: paisa.default(100_000),
      saheliRefereePaisa: paisa.default(50_000),
      saheliQualifyingDays: z.int().min(1).default(30),
      bajiInvitePaisa: paisa.default(50_000),
    })
    .prefault({}),
  app: z
    .object({
      minVersion: z.string().default('1.0.0'),
      maintenance: z.boolean().default(false),
      customerHelpline: z.string().default('111-MASI-00'),
      workerHelpline: z.string().default('0800-MASI1'),
      safetyHelpline: z.string().default('0300-SAFE-24'),
      supportHours: z.string().default('08:00–23:00'),
    })
    .prefault({}),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SettingsInput = z.input<typeof settingsSchema>;
export type SettingsSection = keyof Settings;

export const SETTINGS_SECTIONS = Object.keys(settingsSchema.shape) as SettingsSection[];

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({});

/**
 * Merges stored sections over the defaults (unknown keys are dropped). A
 * section that no longer validates (e.g. after a field became stricter) falls
 * back to its defaults instead of taking the API down.
 */
export function resolveSettings(stored: Partial<Record<string, unknown>>): Settings {
  const sections = Object.fromEntries(
    SETTINGS_SECTIONS.map((key) => {
      const parsed = settingsSchema.shape[key].safeParse(stored[key] ?? {});
      return [key, parsed.success ? parsed.data : DEFAULT_SETTINGS[key]];
    }),
  );
  return sections as Settings;
}
