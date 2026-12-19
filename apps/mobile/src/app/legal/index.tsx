import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AppBar, Button, Footer, ListenButton, Screen, Segmented, Text } from '@/components/ui';
import { PolicyText } from '@/components/app/PolicyText';
import { QueryState } from '@/components/app/QueryState';
import { loc, longDate } from '@/lib/format';
import { usePolicy, type PolicyKind } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';

const KINDS: PolicyKind[] = ['customer_terms', 'privacy', 'worker_rules'];

/** c-legal — Terms / Privacy / Worker rules, readable before and after login. */
export default function LegalScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const initial = KINDS.includes(params.tab as PolicyKind) ? (params.tab as PolicyKind) : KINDS[0];
  const [tab, setTab] = useState<PolicyKind>(initial ?? 'customer_terms');
  const { t, language } = useI18n();
  const policy = usePolicy(tab);
  const text = policy.data ? loc(policy.data.content, language) : '';

  return (
    <Screen
      scroll
      header={
        <AppBar
          title={t('legal.title')}
          right={text ? <ListenButton text={text} size="sm" /> : undefined}
        />
      }
      refreshing={policy.isRefetching}
      onRefresh={() => void policy.refetch()}
      footer={
        <Footer>
          <Button
            label={t('legal.understood')}
            size="lg"
            fullWidth
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            testID="legal-done"
          />
        </Footer>
      }
    >
      <Segmented
        items={[
          { value: 'customer_terms', label: t('legal.terms') },
          { value: 'privacy', label: t('legal.privacy') },
          { value: 'worker_rules', label: t('legal.workerRules') },
        ]}
        value={tab}
        onChange={setTab}
      />
      <QueryState query={policy}>
        {(p) => (
          <>
            <Text variant="cap" color="muted">
              {t('legal.updated', { date: longDate(p.publishedAt, language) })}
            </Text>
            <PolicyText source={loc(p.content, language)} />
          </>
        )}
      </QueryState>
    </Screen>
  );
}
