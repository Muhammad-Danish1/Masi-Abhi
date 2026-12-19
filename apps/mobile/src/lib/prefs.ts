import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { api } from './api';
import { identity } from '@masi/contracts';

type Prefs = identity.UserPrefs;

/** What an unset preference means (the design's defaults). */
export const PREF_DEFAULTS: Required<Prefs> = {
  push: true,
  whatsappUpdates: true,
  promos: false,
  locationMatchOnCheckIn: true,
  voiceHelp: true,
  voiceSpeed: 'normal',
  jobAlarm: true,
  whatsappJobAlerts: true,
  autoOfflineAt21: true,
};

export function resolvePrefs(prefs: Prefs | undefined): Required<Prefs> {
  return { ...PREF_DEFAULTS, ...prefs };
}

/**
 * Flips a preference straight away (optimistic) and saves it; the switch
 * goes back if the save fails.
 */
export function useSavePrefs(userId: string | null) {
  const client = useQueryClient();
  const key = ['me', userId];
  return useMutation({
    mutationFn: (prefs: Prefs) => api.call(identity.updateSettings, { input: { prefs } }),
    onMutate: async (prefs) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<identity.Me>(key);
      if (before) client.setQueryData(key, { ...before, prefs: { ...before.prefs, ...prefs } });
      return { before };
    },
    onError: (_e, _prefs, context) => {
      if (context?.before) client.setQueryData(key, context.before);
    },
    onSuccess: (me) => client.setQueryData(key, me),
  });
}

/** Asks for notification permission; false when the user (or the OS) says no. */
export async function ensurePushPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}
