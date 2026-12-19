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
} from 'lucide-react-native';

const icons: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  utensils: Utensils,
  shirt: Shirt,
  'chef-hat': ChefHat,
  baby: Baby,
  'heart-handshake': HeartHandshake,
  'spray-can': SprayCan,
  'party-popper': PartyPopper,
};

/** The catalog stores lucide icon names; unknown names fall back to a tool. */
export function serviceIcon(name: string): LucideIcon {
  return icons[name] ?? Wrench;
}
