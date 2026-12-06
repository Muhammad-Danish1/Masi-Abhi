import { router } from 'expo-router';
import { Smartphone } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import {
  AppBar,
  Button,
  Col,
  Field,
  Footer,
  IconBox,
  Input,
  Option,
  Screen,
  Text,
} from '@/components/ui';
import { authClient } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { pkMobile } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useSession } from '@/providers/session';

/** c-login — mobile number, optional WhatsApp copy of the code. */
export default function LoginScreen() {
  const { t, language } = useI18n();
  const { introSeen } = useSession();
  const [local, setLocal] = useState('');
  const [whatsapp, setWhatsapp] = useState(true);
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phone = pkMobile(local);
  const invalid = touched && !phone;

  const send = async () => {
    setTouched(true);
    if (!phone || sending) return;
    setSending(true);
    setError(null);
    try {
      const { resendInSeconds } = await authClient.sendOtp(phone, { whatsapp });
      router.push({
        pathname: '/otp',
        params: { phone, resendIn: String(resendInSeconds), whatsapp: whatsapp ? '1' : '0' },
      });
    } catch (e) {
      setError(errorMessage(e, language));
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen
      scroll
      header={introSeen ? <AppBar onBack={() => router.replace('/language')} /> : <AppBar />}
      footer={
        <Footer clear>
          <Button
            label={t('auth.sendCode')}
            size="lg"
            fullWidth
            loading={sending}
            disabled={local.length === 0}
            onPress={() => void send()}
            testID="send-code"
          />
          <Text variant="cap" color="muted" align="center">
            {t('auth.agreePrefix')}{' '}
            <Text
              variant="cap"
              weight={700}
              color="primary"
              onPress={() => router.push({ pathname: '/legal', params: { tab: 'customer_terms' } })}
            >
              {t('auth.terms')}
            </Text>{' '}
            {t('auth.and')}{' '}
            <Text
              variant="cap"
              weight={700}
              color="primary"
              onPress={() => router.push({ pathname: '/legal', params: { tab: 'privacy' } })}
            >
              {t('auth.privacy')}
            </Text>{' '}
            {t('auth.agreeSuffix')}
          </Text>
        </Footer>
      }
    >
      <Col gap={12}>
        <IconBox icon={Smartphone} tone="a" size="lg" />
        <Text variant="display" accessibilityRole="header">
          {t('auth.loginTitle')}
        </Text>
        <Text variant="body" color="muted">
          {t('auth.loginBody')}
        </Text>
      </Col>
      <Field
        label={t('auth.phoneLabel')}
        hint={invalid ? undefined : t('auth.phoneHint')}
        error={invalid ? t('auth.phoneInvalid') : error}
      >
        <Input
          prefix="+92"
          value={local}
          onChangeText={(v) => {
            setLocal(v.replace(/[^\d ]/g, '').slice(0, 12));
            setError(null);
          }}
          onBlur={() => local && setTouched(true)}
          onSubmitEditing={() => void send()}
          placeholder="300 1234567"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          autoFocus
          returnKeyType="send"
          error={invalid || Boolean(error)}
          testID="phone-input"
          accessibilityLabel={t('auth.phoneLabel')}
        />
      </Field>
      <Option
        control="check"
        selected={whatsapp}
        onPress={() => setWhatsapp((v) => !v)}
        title={t('auth.whatsapp')}
        subtitle={t('auth.whatsappSub')}
        style={styles.whatsapp}
        testID="whatsapp-toggle"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  whatsapp: { borderWidth: 0 },
});
