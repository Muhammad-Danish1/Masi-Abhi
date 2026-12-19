import { identity } from '@masi/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, ChevronDown, Gift, Mail } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  Avatar,
  Button,
  Col,
  Field,
  Footer,
  Icon,
  IconBox,
  Input,
  Option,
  Screen,
  Sheet,
  Tag,
  Text,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { errorMessage, fieldErrors } from '@/lib/errors';
import { useAppConfig } from '@/lib/queries';
import { pickPhoto, uploadFile } from '@/lib/upload';
import { useI18n } from '@/providers/i18n';
import { useSession } from '@/providers/session';
import { colors } from '@/theme';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * c-profile-setup (and the edit form under Profile): photo, name, optional
 * email, city and a referral code the first time.
 */
export function ProfileForm({
  header,
  initial,
  submitLabel,
  showReferral,
  onSaved,
}: {
  header: ReactNode;
  initial?: { fullName: string; email: string | null; photoUrl: string | null };
  submitLabel: string;
  showReferral: boolean;
  onSaved?: (me: identity.Me) => void;
}) {
  const { t, language } = useI18n();
  const { userId } = useSession();
  const toast = useToast();
  const client = useQueryClient();
  const config = useAppConfig();
  const [fullName, setFullName] = useState(initial?.fullName ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [referral, setReferral] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; mimeType: string; size: number } | null>(null);
  const [touched, setTouched] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [waitlisted, setWaitlisted] = useState<string | null>(null);

  const nameError = touched && fullName.trim().length < 2 ? t('setup.nameInvalid') : null;
  const emailError =
    touched && email.trim() && !EMAIL.test(email.trim()) ? t('setup.emailInvalid') : null;

  const save = useMutation({
    mutationFn: async () => {
      const photoPath = photo ? await uploadFile('profile_photo', photo) : undefined;
      return api.call(identity.saveCustomerProfile, {
        input: {
          fullName: fullName.trim(),
          email: email.trim() || undefined,
          photoPath,
          referralCode: showReferral && referral.trim() ? referral.trim() : undefined,
        },
      });
    },
    onSuccess: (me) => {
      client.setQueryData(['me', userId], me);
      onSaved?.(me);
    },
  });
  const serverErrors = fieldErrors(save.error);
  const referralError =
    (save.error as { reason?: string } | null)?.reason === 'referral.invalid_code'
      ? errorMessage(save.error, language)
      : null;

  const submit = () => {
    setTouched(true);
    if (fullName.trim().length < 2 || (email.trim() && !EMAIL.test(email.trim()))) return;
    save.mutate(undefined, {
      onError: (e) => {
        if ((e as { reason?: string }).reason !== 'referral.invalid_code')
          toast.show(errorMessage(e, language), 'error');
      },
    });
  };

  const choosePhoto = async () => {
    const result = await pickPhoto('library');
    if (result.kind === 'denied') toast.show(t('setup.photoDenied'), 'error');
    if (result.kind === 'picked') setPhoto(result);
  };

  const cities = config.data?.cities ?? [{ code: 'lahore', name: 'Lahore', live: true }];

  return (
    <Screen
      scroll
      header={header}
      footer={
        <Footer>
          <Button
            label={submitLabel}
            size="lg"
            fullWidth
            loading={save.isPending}
            onPress={submit}
            testID="profile-save"
          />
        </Footer>
      }
    >
      <Col gap={20}>
        <Col align="center" gap={8}>
          <Pressable
            onPress={() => void choosePhoto()}
            accessibilityRole="button"
            accessibilityLabel={t('setup.photo')}
            testID="pick-photo"
          >
            <Avatar uri={photo?.uri ?? initial?.photoUrl} seed={userId ?? ''} size={104} />
            <View style={styles.camera}>
              <IconBox icon={Camera} tone="pp" size="sm" />
            </View>
          </Pressable>
          <Text variant="cap" color="muted">
            {t('setup.photo')}
          </Text>
        </Col>
        <Field label={t('setup.fullName')} error={nameError ?? serverErrors.fullName}>
          <Input
            value={fullName}
            onChangeText={setFullName}
            placeholder={t('setup.namePlaceholder')}
            autoComplete="name"
            textContentType="name"
            autoCapitalize="words"
            error={Boolean(nameError)}
            maxLength={80}
            testID="full-name"
          />
        </Field>
        <Field
          label={t('setup.email')}
          optionalLabel={t('common.optional')}
          error={emailError ?? serverErrors.email}
        >
          <Input
            value={email}
            onChangeText={setEmail}
            placeholder="aap@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            iconLeft={Mail}
            error={Boolean(emailError)}
            testID="email"
          />
        </Field>
        <Field label={t('setup.city')}>
          <Pressable
            onPress={() => setCityOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('setup.city')}
            style={styles.select}
            testID="city"
          >
            <Text variant="bodyLg" style={styles.grow}>
              Lahore
            </Text>
            <Icon icon={ChevronDown} size="md" color="muted" />
          </Pressable>
        </Field>
        {showReferral ? (
          <Field
            label={t('setup.referral')}
            optionalLabel={t('common.optional')}
            error={referralError}
          >
            <Input
              value={referral}
              onChangeText={(v) => setReferral(v.toUpperCase())}
              placeholder={t('setup.referralPlaceholder')}
              autoCapitalize="characters"
              iconLeft={Gift}
              error={Boolean(referralError)}
              maxLength={20}
              testID="referral"
            />
          </Field>
        ) : null}
      </Col>
      <Sheet open={cityOpen} onClose={() => setCityOpen(false)} title={t('setup.city')}>
        <Col gap={10}>
          {cities.map((c) => (
            <Option
              key={c.code}
              selected={c.code === 'lahore'}
              title={c.name}
              trailing={
                c.live ? undefined : (
                  <Tag
                    label={waitlisted === c.code ? t('common.done') : t('address.comingSoon')}
                    tone={waitlisted === c.code ? 's' : 'a'}
                  />
                )
              }
              control={c.live ? 'radio' : 'none'}
              onPress={() => {
                if (c.live) return setCityOpen(false);
                void api
                  .call(identity.joinWaitlist, { input: { city: c.name } })
                  .then(() => {
                    setWaitlisted(c.code);
                    toast.show(t('home.notServedTitle', { area: c.name }), 'info');
                  })
                  .catch((e: unknown) => toast.show(errorMessage(e, language), 'error'));
              }}
            />
          ))}
        </Col>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  camera: { position: 'absolute', right: 0, bottom: 4 },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
});
