import {
  Baby,
  ChefHat,
  HeartHandshake,
  PartyPopper,
  Shirt,
  Sparkles,
  SprayCan,
  Utensils,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

/** Same lucide names the mobile app renders (apps/mobile/src/lib/serviceIcons.ts). */
export const SERVICE_ICONS: { key: string; label: string; icon: LucideIcon }[] = [
  { key: 'sparkles', label: 'Safai', icon: Sparkles },
  { key: 'utensils', label: 'Bartan / kitchen', icon: Utensils },
  { key: 'shirt', label: 'Kapre / istri', icon: Shirt },
  { key: 'chef-hat', label: 'Khana (cook)', icon: ChefHat },
  { key: 'baby', label: 'Bachay', icon: Baby },
  { key: 'heart-handshake', label: 'Buzurg care', icon: HeartHandshake },
  { key: 'spray-can', label: 'Deep clean', icon: SprayCan },
  { key: 'party-popper', label: 'Dawat / event', icon: PartyPopper },
];

export function serviceIcon(key: string): LucideIcon {
  return SERVICE_ICONS.find((i) => i.key === key)?.icon ?? Wrench;
}

export const TASK_LABELS: Record<string, string> = {
  jharu_pocha: 'Jharu pocha',
  dusting: 'Dusting',
  washroom: 'Washroom',
  bartan: 'Bartan',
  kapre: 'Kapre',
  istri: 'Istri',
  khana: 'Khana',
  bachay: 'Bachay',
  buzurg: 'Buzurg',
  deep_clean: 'Deep clean',
  event_help: 'Event help',
};
