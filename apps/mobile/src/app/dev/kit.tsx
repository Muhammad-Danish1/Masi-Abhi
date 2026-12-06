import {
  Bell,
  Calendar as CalendarIcon,
  ChevronLeft,
  Clock,
  Home,
  MapPin,
  MessageCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  AppBar,
  Avatar,
  Badge,
  Bubble,
  Button,
  Calendar,
  Card,
  Checkbox,
  Chip,
  Col,
  DateChip,
  Divider,
  EmptyState,
  ErrorState,
  Field,
  Grid,
  IconBox,
  IconButton,
  Input,
  KeyValue,
  Link,
  List,
  ListenButton,
  ListItem,
  LiveDot,
  Logo,
  MapView,
  Modal,
  OtpInput,
  Option,
  Progress,
  Qty,
  Radio,
  Row,
  Screen,
  SectionHeader,
  Segmented,
  Sheet,
  Skeleton,
  SkeletonList,
  Slot,
  SosButton,
  Steps,
  Switch,
  Tabs,
  Tag,
  Text,
  Timeline,
  UploadTile,
  useToast,
  VoiceBars,
} from '@/components/ui';
import { ApiError } from '@masi/api-client';
import { colors } from '@/theme';

/** Every kit component in its states — compared against design-source/Main.dc.html. */
export default function KitGallery() {
  const toast = useToast();
  const [seg, setSeg] = useState<'up' | 'active' | 'past'>('up');
  const [tab, setTab] = useState<'aaj' | 'up' | 'monthly' | 'history'>('aaj');
  const [otp, setOtp] = useState('48');
  const [on, setOn] = useState(true);
  const [qty, setQty] = useState(3);
  const [opt, setOpt] = useState('part');
  const [sheet, setSheet] = useState(false);
  const [modal, setModal] = useState(false);
  const [date, setDate] = useState('2026-12-09');

  return (
    <Screen
      header={<AppBar title="Design system" subtitle="Masi Abhi component kit" />}
      padded={false}
    >
      <ScrollView contentContainerStyle={styles.body} testID="kit-scroll">
        <Section title="Brand & typography">
          <Row gap={16}>
            <Logo size={56} />
            <Col grow gap={2}>
              <Text variant="display">Display 28</Text>
              <Text variant="cap" color="muted">
                Plus Jakarta Sans · 4px grid
              </Text>
            </Col>
          </Row>
          <Text variant="h1">Heading 1 · 22 / 800</Text>
          <Text variant="h2">Heading 2 · 17 / 800</Text>
          <Text variant="h3">Heading 3 · 15 / 700</Text>
          <Text variant="body">Body · 14 / 500 · Verified masi, roz aap ke ghar</Text>
          <Text variant="sm">Small · 13 / 500</Text>
          <Text variant="cap">Caption · 12 / 500</Text>
          <Text variant="micro">Overline · 11 / 800</Text>
        </Section>

        <Section title="Buttons">
          <Row gap={12} wrap>
            <Button label="Primary" />
            <Button label="Accent" variant="accent" />
            <Button label="Dark" variant="dark" />
            <Button label="Outline" variant="outline" />
            <Button label="Soft" variant="soft" />
            <Button label="Danger" variant="danger" />
            <Button label="Danger outline" variant="dangerOutline" />
            <Button label="Disabled" disabled />
            <Button label="Loading" loading />
          </Row>
          <Row gap={12} wrap>
            <Button label="Large 56" size="lg" />
            <Button label="Small 40" size="sm" />
            <Button label="XS 32" size="xs" />
          </Row>
          <Row gap={12} wrap>
            <IconButton icon={ChevronLeft} accessibilityLabel="Back" />
            <IconButton icon={Plus} tone="primary" accessibilityLabel="Add" />
            <IconButton icon={Bell} accessibilityLabel="Notifications" dot />
            <IconButton icon={MessageCircle} tone="soft" accessibilityLabel="Chat" badge={3} />
            <ListenButton text="Masi Abhi mein khush aamdeed" />
            <Link label="Text link" onPress={() => toast.show('Link dabaya')} />
          </Row>
          <Button label="Full width CTA" size="lg" fullWidth iconRight={Sparkles} />
        </Section>

        <Section title="Inputs">
          <Field label="Default">
            <Input placeholder="Apna naam likhein" />
          </Field>
          <Field label="Phone" hint="Is number pe OTP aayega">
            <Input prefix="+92" defaultValue="300 1234567" keyboardType="phone-pad" />
          </Field>
          <Field label="Error" error="Sahi CNIC number likhein">
            <Input defaultValue="12345" error />
          </Field>
          <Field label="Notes" optionalLabel="(optional)">
            <Input area placeholder="Kuch aur batana ho to…" />
          </Field>
          <OtpInput value={otp} onChange={setOtp} autoFocus={false} length={6} />
          <Row gap={12} wrap>
            <Radio on />
            <Radio on={false} />
            <Checkbox on />
            <Checkbox on={false} />
            <Switch value={on} onChange={setOn} accessibilityLabel="Toggle" />
            <Switch value={false} accessibilityLabel="Off" />
            <Qty value={qty} onChange={setQty} min={1} label="Rooms" />
          </Row>
        </Section>

        <Section title="Chips, tags, tabs">
          <Row gap={8} wrap>
            <Chip label="Safai" state="on" onPress={() => undefined} />
            <Chip label="Bartan" onPress={() => undefined} />
            <Chip label="Kapre" state="soft" onPress={() => undefined} />
            <Chip label="+ Add" onPress={() => undefined} />
          </Row>
          <Row gap={8} wrap>
            <Tag label="Verified" tone="s" />
            <Tag label="Pending" tone="a" />
            <Tag label="Cancelled" tone="d" />
            <Tag label="Monthly" tone="p" />
            <Tag label="Draft" tone="m" />
            <Tag label="Info" tone="i" />
            <Tag label="BEST MATCH" tone="solid" />
            <Tag label="Level 2" tone="p" pill icon={ShieldCheck} />
            <Badge count={3} />
            <LiveDot tone="success" />
          </Row>
          <Segmented
            value={seg}
            onChange={setSeg}
            items={[
              { value: 'up', label: 'Upcoming' },
              { value: 'active', label: 'Active' },
              { value: 'past', label: 'Past' },
            ]}
          />
          <Tabs
            padded={false}
            value={tab}
            onChange={setTab}
            items={[
              { value: 'aaj', label: 'Aaj' },
              { value: 'up', label: 'Upcoming' },
              { value: 'monthly', label: 'Monthly' },
              { value: 'history', label: 'History' },
            ]}
          />
          <Steps total={5} current={2} />
          <Progress value={0.6} />
          <Progress value={0.35} tone="accent" />
        </Section>

        <Section title="Cards & list items">
          <List>
            <ListItem
              title="List row · 64 min"
              subtitle="Icon box 40 (r12) + 12 gap"
              leading={<IconBox icon={MapPin} />}
              onPress={() => undefined}
            />
            <ListItem
              title="Shazia Bibi"
              subtitle="Avatar 48 · sizes 32/40/48/56/64/80/104"
              leading={<Avatar seed="shazia" />}
              trailing={<Tag label="Active" tone="s" />}
            />
          </List>
          <Row gap={12}>
            {['ayesha', 'shazia', 'sana', 'rubina'].map((s) => (
              <Avatar key={s} seed={s} size={40} />
            ))}
            <Avatar kind="girl" size={40} />
            <Avatar kind="man" size={40} ring="accent" />
          </Row>
          <Option
            selected={opt === 'part'}
            onPress={() => setOpt('part')}
            title="Part-time"
            subtitle="3 ghante roz · Rs 15,000 / mahina"
            leading={<IconBox icon={Clock} />}
          />
          <Option
            selected={opt === 'live'}
            onPress={() => setOpt('live')}
            title="Live-in"
            subtitle="Ghar pe rehti hai"
            leading={<IconBox icon={Home} tone="a" />}
          />
          <Card variant="primary" padding={20} gap={10}>
            <Tag label="MONTHLY MASI" tone="solid" pill />
            <Text variant="h1" color="white">
              Verified masi, roz aap ke ghar
            </Text>
            <Text variant="cap" color="onPrimaryMuted">
              Pehle trial day. Masi chhor jaye to 48 ghante mein replacement.
            </Text>
          </Card>
          <Grid columns={2}>
            <Card variant="accent" gap={8}>
              <IconBox icon={Wallet} tone="a" />
              <Text variant="h3">Accent card</Text>
            </Card>
            <Card variant="soft" gap={8}>
              <IconBox icon={Users} tone="w" />
              <Text variant="h3">Soft card</Text>
            </Card>
          </Grid>
          <Card gap={10}>
            <KeyValue label="Masi ki salary" value="Rs 15,000" />
            <KeyValue label="Placement fee (qist 1)" value="Rs 3,750" />
            <Divider dashed />
            <KeyValue label="Total" value="Rs 18,750" total />
          </Card>
        </Section>

        <Section title="Calendar, dates, slots">
          <Calendar
            month="2026-12"
            days={{
              '2026-12-01': 'p',
              '2026-12-02': 'p',
              '2026-12-03': 'l',
              '2026-12-04': 'a',
              '2026-12-05': 'off',
              '2026-12-06': 'today',
              [date]: 'on',
            }}
            onSelect={setDate}
          />
          <Row gap={8}>
            <DateChip day="8" weekday="Pir" />
            <DateChip day="9" weekday="Mangal" selected />
            <DateChip day="10" weekday="Budh" disabled />
          </Row>
          <Row gap={8}>
            <Slot label="9:00" />
            <Slot label="10:00" selected />
            <Slot label="11:00" off />
          </Row>
        </Section>

        <Section title="Timeline, chat, misc">
          <Timeline
            items={[
              { key: '1', title: 'Request mil gayi', subtitle: 'Aaj 10:30', state: 'done' },
              {
                key: '2',
                title: 'Hiring manager baat kar rahi hain',
                subtitle: '24 ghante ke andar',
                state: 'now',
                icon: Clock,
              },
              { key: '3', title: 'Shortlist tayyar', state: 'off', icon: Users },
            ]}
          />
          <Bubble text="Assalam-o-Alaikum Baji, main 9 baje aa jaungi" time="8:42" />
          <Bubble text="Theek hai, shukriya" time="8:43" out />
          <Row gap={16}>
            <SosButton size={64} />
            <VoiceBars progress={0.4} />
          </Row>
          <UploadTile label="CNIC front" hint="Photo saaf honi chahiye" />
          <MapView
            height={180}
            radius={18}
            pins={[
              {
                key: 'home',
                x: 0.5,
                y: 0.5,
                node: <IconBox icon={MapPin} tone="pp" size="sm" circle />,
              },
            ]}
          />
        </Section>

        <Section title="States">
          <Skeleton height={20} width="60%" />
          <SkeletonList rows={2} />
          <EmptyState
            icon={CalendarIcon}
            title="Abhi koi booking nahi"
            body="Nayi booking yahan dikhegi."
            action={{ label: 'Booking karein', onPress: () => undefined }}
          />
          <ErrorState
            error={new ApiError(0, 'network', 'offline')}
            onRetry={() => toast.show('Dobara koshish…')}
          />
          <Row gap={12} wrap>
            <Button label="Sheet" variant="outline" onPress={() => setSheet(true)} />
            <Button label="Modal" variant="outline" onPress={() => setModal(true)} />
            <Button
              label="Toast"
              variant="outline"
              onPress={() => toast.show('Address save ho gaya', 'success')}
            />
          </Row>
        </Section>
        <View style={{ height: 40, backgroundColor: colors.bg }} />
      </ScrollView>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Chhutti request"
        subtitle="Kis din masi nahi aayegi?"
        footer={
          <Button label="Request bhejein" size="lg" fullWidth onPress={() => setSheet(false)} />
        }
      >
        <Option
          selected
          title="Kal — Mangal 9 Dec"
          onPress={() => undefined}
          leading={<IconBox icon={Utensils} />}
        />
      </Sheet>
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        icon={ShieldCheck}
        title="Logout karein?"
        body="Aap dobara apne number se login kar sakti hain."
        actions={[
          { label: 'Haan, logout', variant: 'danger', onPress: () => setModal(false) },
          { label: 'Cancel', variant: 'outline', onPress: () => setModal(false) },
        ]}
      />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card padding={20} gap={16}>
      <SectionHeader title={title} />
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { gap: 20, paddingHorizontal: 20, paddingBottom: 24 },
});
