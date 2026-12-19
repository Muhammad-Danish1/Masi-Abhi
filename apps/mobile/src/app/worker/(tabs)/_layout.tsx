import { Tabs } from 'expo-router';
import { BriefcaseBusiness, House, UserRound, Wallet } from 'lucide-react-native';
import { TabBar, type TabItem } from '@/components/navigation/TabBar';

const items: readonly TabItem[] = [
  { name: 'index', label: 'nav.home', icon: House },
  { name: 'jobs', label: 'nav.myWork', icon: BriefcaseBusiness },
  { name: 'earnings', label: 'nav.earnings', icon: Wallet },
  { name: 'profile', label: 'nav.profile', icon: UserRound },
];

export default function WorkerTabs() {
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
