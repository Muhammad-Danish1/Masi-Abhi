import type { LucideIcon } from 'lucide-react-native';
import { ChevronRight } from 'lucide-react-native';
import { Col, Icon, IconBox, ListItem, Row, Switch, Text } from '@/components/ui';

/** A settings row with a switch (title, optional subtitle). */
export function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
  testID,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  testID?: string;
}) {
  return (
    <ListItem
      title={title}
      subtitle={subtitle}
      trailing={<Switch value={value} onChange={onChange} accessibilityLabel={title} />}
      testID={testID}
    />
  );
}

/** A settings row that opens something, with the current value on the end. */
export function LinkRow({
  icon,
  title,
  value,
  onPress,
  danger,
  testID,
  trailingIcon,
}: {
  icon?: LucideIcon;
  title: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  testID?: string;
  trailingIcon?: LucideIcon;
}) {
  return (
    <ListItem
      leading={icon ? <IconBox icon={icon} tone={danger ? 'd' : 'p'} size="sm" /> : undefined}
      title={title}
      titleColor={danger ? 'danger' : undefined}
      onPress={onPress}
      testID={testID}
      trailing={
        <Row gap={6}>
          {value ? (
            <Text variant="sm" color="muted">
              {value}
            </Text>
          ) : null}
          {onPress ? (
            <Icon
              icon={trailingIcon ?? ChevronRight}
              size="md"
              color={danger ? 'danger' : 'faint'}
            />
          ) : null}
        </Row>
      }
    />
  );
}

export function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Col gap={8}>
      <Text variant="micro" color="muted">
        {title}
      </Text>
      {children}
    </Col>
  );
}
