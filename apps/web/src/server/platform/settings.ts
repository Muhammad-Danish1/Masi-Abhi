import { resolveSettings, settingsSchema, type Settings, type Clock } from '@masi/core';
import { schema, type Executor } from '@masi/db';
import type { z } from 'zod';

type SectionKey = keyof Settings;

/**
 * Business settings with a short in-process cache. Reads are frequent (every
 * price quote) and writes rare (admin), so a 30 s TTL is plenty; a write in
 * this process invalidates immediately.
 */
export interface SettingsStore {
  get(): Promise<Settings>;
  /** Replaces one section (validated); returns the resolved settings. */
  update<K extends SectionKey>(
    executor: Executor,
    section: K,
    value: z.input<(typeof settingsSchema.shape)[K]>,
    actorId: string | null,
  ): Promise<Settings>;
  invalidate(): void;
}

const TTL_MS = 30_000;

export function createSettingsStore(db: Executor, clock: Clock): SettingsStore {
  let cached: { value: Settings; at: number } | undefined;

  async function load(executor: Executor): Promise<Settings> {
    const rows = await executor.select().from(schema.settings);
    return resolveSettings(Object.fromEntries(rows.map((r) => [r.key, r.value])));
  }

  return {
    async get() {
      const now = clock.now().getTime();
      if (cached && now - cached.at < TTL_MS) return cached.value;
      const value = await load(db);
      cached = { value, at: now };
      return value;
    },
    async update(executor, section, value, actorId) {
      const parsed = settingsSchema.shape[section].parse(value) as Record<string, unknown>;
      await executor
        .insert(schema.settings)
        .values({ key: section, value: parsed, updatedBy: actorId })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { value: parsed, updatedBy: actorId, updatedAt: clock.now() },
        });
      cached = undefined;
      return load(executor);
    },
    invalidate() {
      cached = undefined;
    },
  };
}
