import { router, useLocalSearchParams } from 'expo-router';
import { Clock, LockKeyhole } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppBar,
  Button,
  Col,
  Footer,
  Icon,
  IconBox,
  Link,
  OtpInput,
  Row,
  Screen,
  Text,
  useToast,
} from '@/components/ui';
import { authClient } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { displayPhone } from '@/lib/format';
import { useI18n } from '@/providers/i18n';
import { useSession } from '@/providers/session';

/** c-otp — 6 digits, auto-submits when complete; resend after the countdown. */
export default function OtpScreen() {
  const params = useLocalSearchParams<{ phone?: string; resendIn?: string; whatsapp?: string }>();
  const phone = params.phone ?? '';
  const { t, language } = useI18n();
  const { signIn } = useSession();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [left, setLeft] = useState(Number(params.resendIn ?? 30) || 30);
  const submitted = useRef<string | null>(null);

  useEffect(() => {
    if (!phone) router.replace('/login');
  }, [phone]);

  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  const verify = useCallback(
    async (value: string) => {
      // The same code is never sent twice (double tap, auto-submit + button).
      if (value.length !== 6 || verifying || submitted.current === value) return;
      submitted.current = value;
      setVerifying(true);
      setError(null);
      try {
        const session = await authClient.verifyOtp(phone, value);
        await signIn(session);
      } catch (e) {
        setError(errorMessage(e, language));
        setCode('');
        submitted.current = null;
      } finally {
        setVerifying(false);
      }
    },
    [phone, verifying, signIn, language],
  );

  const resend = async (whatsapp: boolean) => {
    if (left > 0 || resending) return;
    setResending(true);
    try {
      const { resendInSeconds } = await authClient.sendOtp(phone, { whatsapp });
      setLeft(resendInSeconds);
      toast.show(t('auth.resent'), 'success');
    } catch (e) {
      toast.show(errorMessage(e, language), 'error');
    } finally {
      setResending(false);
    }
  };

  const mmss = `0:${String(Math.max(left, 0)).padStart(2, '0')}`;

  return (
    <Screen
      scroll
      header={<AppBar />}
      footer={
        <Footer clear>
          <Button
            label={t('auth.verify')}
            size="lg"
            fullWidth
            loading={verifying}
            disabled={code.length !== 6}
            onPress={() => void verify(code)}
            testID="verify"
          />
          <Link
            label={t('auth.whatsappCode')}
            onPress={() => void resend(true)}
            color={left > 0 ? 'faint' : 'primary'}
            testID="whatsapp-code"
          />
        </Footer>
      }
    >
      <Col gap={12}>
        <IconBox icon={LockKeyhole} tone="a" size="lg" />
        <Text variant="display" accessibilityRole="header">
          {t('auth.otpTitle')}
        </Text>
        <Text variant="body" color="muted">
          {t('auth.otpBody', { phone: displayPhone(phone) })}{' '}
          <Text variant="body" weight={700} color="primary" onPress={() => router.back()}>
            {t('auth.changeNumber')}
          </Text>
        </Text>
      </Col>
      <Col gap={12}>
        <OtpInput
          value={code}
          onChange={(v) => {
            setCode(v);
            setError(null);
            if (v.length === 6) void verify(v);
          }}
          error={Boolean(error)}
          testID="otp-input"
        />
        {error ? (
          <Text variant="sm" color="danger" accessibilityRole="alert" testID="otp-error">
            {error}
          </Text>
        ) : null}
        <Row gap={6} justify="center">
          <Icon icon={Clock} size="sm" color="muted" />
          {left > 0 ? (
            <Text variant="sm" color="muted">
              {t('auth.resendIn', { time: '' })}
              <Text variant="sm" weight={700}>
                {mmss}
              </Text>
            </Text>
          ) : (
            <Link
              label={t('auth.resend')}
              onPress={() => void resend(params.whatsapp === '1')}
              testID="resend"
            />
          )}
        </Row>
        {__DEV__ ? (
          <Text variant="cap" color="faint" align="center">
            {t('auth.devHint')}
          </Text>
        ) : null}
      </Col>
    </Screen>
  );
}
