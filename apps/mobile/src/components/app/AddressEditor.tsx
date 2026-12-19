import { identity } from '@masi/contracts';
import type { AddressLabel } from '@masi/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Briefcase,
  Home,
  MapPin,
  MapPinned,
  Navigation,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react-native';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  Card,
  Chip,
  Col,
  Field,
  Footer,
  Icon,
  IconBox,
  IconButton,
  Input,
  Link,
  MapView,
  Row,
  Text,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { errorMessage, fieldErrors } from '@/lib/errors';
import { LAHORE, locate, openAppSettings, type Point } from '@/lib/location';
import { keys, nearestArea, useAppConfig } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';
import { meKey } from '@/providers/session';
import { colors, radius, size, textStyle } from '@/theme';

const LABELS: { value: AddressLabel; icon: typeof Home; key: 'home' | 'office' | 'other' }[] = [
  { value: 'home', icon: Home, key: 'home' },
  { value: 'office', icon: Briefcase, key: 'office' },
  { value: 'other', icon: MapPin, key: 'other' },
];

/**
 * c-address — pin on the map (GPS or area search), house number, landmark
 * and label. The illustrated map stands in for Google Maps until its key is
 * configured; the pin point comes from GPS or the chosen area's centre.
 */
export function AddressEditor({
  initial,
  start,
  header,
  onSaved,
}: {
  initial?: identity.Address;
  start?: Point | null;
  /** Back button etc. drawn over the map. */
  header?: ReactNode;
  onSaved: (address: identity.Address) => void;
}) {
  const { t, language, script } = useI18n();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const client = useQueryClient();
  const config = useAppConfig();
  const areas = useMemo(() => config.data?.areas ?? [], [config.data]);
  const searchRef = useRef<TextInputInstance>(null);

  const [point, setPoint] = useState<Point>(
    initial ? { lat: initial.lat, lng: initial.lng } : (start ?? LAHORE),
  );
  const [pickedArea, setPickedArea] = useState<string | null>(initial?.areaText ?? null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [line1, setLine1] = useState(initial?.line1 ?? '');
  const [landmark, setLandmark] = useState(initial?.landmark ?? '');
  const [label, setLabel] = useState<AddressLabel>(initial?.label ?? 'home');
  const [touched, setTouched] = useState(false);
  const [locating, setLocating] = useState(false);

  const area = useMemo(() => nearestArea(areas, point), [areas, point]);
  const areaText = area?.name ?? pickedArea ?? t('address.pinArea');
  const notServed = area ? area.status !== 'live' : areas.length > 0;
  const matches = query.trim()
    ? areas.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6)
    : areas.filter((a) => a.status === 'live').slice(0, 6);

  const save = useMutation({
    mutationFn: () => {
      const input = {
        label,
        line1: line1.trim(),
        areaText: area?.name ?? pickedArea ?? 'Lahore',
        landmark: landmark.trim() || undefined,
        lat: point.lat,
        lng: point.lng,
      };
      return initial
        ? api.call(identity.updateAddress, { params: { addressId: initial.id }, input })
        : api.call(identity.addAddress, { input });
    },
    onSuccess: (address) => {
      void client.invalidateQueries({ queryKey: keys.addresses });
      void client.invalidateQueries({ queryKey: meKey });
      toast.show(
        address.served
          ? t('address.saved')
          : t('address.notServedBody', { area: address.area?.name ?? address.areaText }),
        address.served ? 'success' : 'info',
      );
      onSaved(address);
    },
    onError: (e) => toast.show(errorMessage(e, language), 'error'),
  });
  const serverErrors = fieldErrors(save.error);
  const line1Error = touched && line1.trim().length < 2 ? t('address.line1Invalid') : null;

  const locateMe = async () => {
    setLocating(true);
    const result = await locate();
    setLocating(false);
    if (result.kind === 'ok') {
      setPoint(result.point);
      setPickedArea(null);
    } else if (result.kind === 'off') toast.show(t('setup.locationOff'), 'error');
    else if (result.kind === 'denied') {
      toast.show(t('setup.locationDenied'), 'info');
      if (!result.canAskAgain) openAppSettings();
    } else toast.show(t('errors.timeout'), 'error');
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.mapWrap}>
        <MapView height={340}>
          <View style={styles.pinWrap} pointerEvents="none">
            <View style={styles.tooltip}>
              <Text variant="cap" weight={700} color="white">
                {t('address.pinHint')}
              </Text>
            </View>
            <IconBox icon={MapPin} tone="pp" size="md" circle />
            <View style={styles.pinShadow} />
          </View>
        </MapView>
        <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
          {header}
          <View style={styles.searchBox}>
            <Icon icon={Search} size="md" color="muted" />
            <TextInput
              ref={searchRef}
              value={query}
              onChangeText={setQuery}
              onFocus={() => setSearching(true)}
              placeholder={t('address.search')}
              placeholderTextColor={colors.faint}
              style={[textStyle('body', script), styles.searchInput]}
              testID="area-search"
              accessibilityLabel={t('address.search')}
            />
            {searching ? (
              <Pressable
                onPress={() => {
                  setQuery('');
                  setSearching(false);
                  searchRef.current?.blur();
                }}
                accessibilityLabel={t('common.close')}
              >
                <Icon icon={X} size="md" color="muted" />
              </Pressable>
            ) : null}
          </View>
        </View>
        {searching ? (
          <Card
            padding={0}
            style={[styles.results, { top: insets.top + 72 }]}
            testID="area-results"
          >
            {matches.map((a) => (
              <Pressable
                key={a.id}
                style={styles.result}
                accessibilityRole="button"
                onPress={() => {
                  if (a.center) setPoint(a.center);
                  setPickedArea(a.name);
                  setQuery('');
                  setSearching(false);
                  searchRef.current?.blur();
                }}
              >
                <Icon icon={MapPinned} size="md" color="primary" />
                <Text variant="body" style={styles.grow}>
                  {a.name}
                </Text>
                {a.status !== 'live' ? (
                  <Text variant="cap" color="accentInk">
                    {t('address.comingSoon')}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </Card>
        ) : null}
        <View style={styles.gps}>
          <IconButton
            icon={Navigation}
            accessibilityLabel={t('address.useCurrent')}
            onPress={() => void locateMe()}
            disabled={locating}
            round
            testID="use-gps"
          />
        </View>
      </View>
      <ScrollView
        style={styles.sheet}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Col gap={16} style={styles.form}>
          <Row gap={12}>
            <IconBox icon={MapPin} tone="p" size="md" />
            <Col grow>
              <Text variant="h3" testID="pin-area">
                {areaText}
              </Text>
              <Text variant="cap" color="muted">
                {t('address.lahore')}
              </Text>
            </Col>
            <Link label={t('address.change')} onPress={() => searchRef.current?.focus()} />
          </Row>
          {notServed ? (
            <Card variant="accent" padding={12} testID="not-served">
              <Row gap={10} align="start">
                <Icon icon={TriangleAlert} size="md" color="accentIcon" />
                <Col grow gap={2}>
                  <Text variant="label">{t('address.notServed')}</Text>
                  <Text variant="cap" color="muted">
                    {t('address.notServedBody', { area: areaText })}
                  </Text>
                </Col>
              </Row>
            </Card>
          ) : null}
          <Field label={t('address.line1')} error={line1Error ?? serverErrors.line1}>
            <Input
              value={line1}
              onChangeText={setLine1}
              placeholder={t('address.line1Placeholder')}
              error={Boolean(line1Error)}
              maxLength={200}
              testID="address-line1"
            />
          </Field>
          <Field label={t('address.landmark')} optionalLabel={t('common.optional')}>
            <Input
              value={landmark}
              onChangeText={setLandmark}
              placeholder={t('address.landmarkPlaceholder')}
              maxLength={120}
              testID="address-landmark"
            />
          </Field>
          <Row gap={8}>
            {LABELS.map((l) => (
              <Chip
                key={l.value}
                label={t(`address.${l.key}`)}
                icon={l.icon}
                state={label === l.value ? 'on' : 'off'}
                onPress={() => setLabel(l.value)}
                testID={`label-${l.value}`}
              />
            ))}
          </Row>
        </Col>
      </ScrollView>
      <Footer>
        <Button
          label={t('address.save')}
          size="lg"
          fullWidth
          loading={save.isPending}
          onPress={() => {
            setTouched(true);
            if (line1.trim().length < 2) return;
            save.mutate();
          }}
          testID="address-save"
        />
      </Footer>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  grow: { flex: 1 },
  mapWrap: { height: 340 },
  pinWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 120,
    alignItems: 'center',
    gap: 6,
  },
  tooltip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.ink,
  },
  pinShadow: { width: 14, height: 4, borderRadius: 2, backgroundColor: 'rgba(20,33,31,0.25)' },
  topBar: {
    position: 'absolute',
    left: size.gutter,
    right: size.gutter,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    boxShadow: '0 8px 24px rgba(20,33,31,0.12)',
  },
  searchInput: { flex: 1, paddingVertical: 0, color: colors.ink },
  results: { position: 'absolute', left: size.gutter, right: size.gutter, zIndex: 10 },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line2,
  },
  gps: { position: 'absolute', right: size.gutter, bottom: 44 },
  sheet: {
    flex: 1,
    marginTop: -28,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.bg,
  },
  form: { padding: size.gutter },
});
