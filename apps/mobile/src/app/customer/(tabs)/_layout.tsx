import { Tabs } from 'expo-router';
import { CalendarDays, House, UserRound, Users, Wallet } from 'lucide-react-native';
import { TabBar, type TabItem } from '@/components/navigation/TabBar';

const items: readonly TabItem[] = [
  { name: 'index', label: 'nav.home', icon: House },
  { name: 'bookings', label: 'nav.bookings', icon: CalendarDays },
  { name: 'my-masi', label: 'nav.myMasi', icon: Users },
  { name: 'wallet', label: 'nav.wallet', icon: Wallet },
  { name: 'profile', label: 'nav.profile', icon: UserRound },
];

export default function CustomerTabs() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <TabBar {...props} items={items} />}
    >
      {items.map((item) => (
        <Tabs.Screen key={item.name} name={item.name} />
      ))}
    </Tabs>
  );
}
