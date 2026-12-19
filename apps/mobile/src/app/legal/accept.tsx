import { content } from '@masi/contracts';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { FileCheck2 } from 'lucide-react-native';
import {
  Button,
  Card,
  Col,
  Footer,
  IconBox,
  Screen,
  SkeletonList,
  Text,
  useToast,
} from '@/components/ui';
import { PolicyText } from '@/components/app/PolicyText';
import { QueryError } from '@/components/app/QueryState';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { loc } from '@/lib/format';
import { keys } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';
import { meKey, useMe, useSession } from '@/providers/session';

/** New policy versions to accept before going on (from `me.pendingPolicies`). */
export default function AcceptPoliciesScreen() {
  const { t, language } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const { signOut } = useSession();
  const me = useMe();
  const pending = me.data?.pendingPolicies ?? [];
  const docs = useQueries({
    queries: pending.map((p) => ({
      queryKey: keys.policy(p.kind),
      queryFn: () => api.call(content.getPolicy, { params: { kind: p.kind } }),
    })),
  });
  const accept = useMutation({
    mutationFn: () =>
      api.call(content.acceptPolicies, { input: { documentIds: pending.map((p) => p.id) } }),
    onSuccess: () => client.invalidateQueries({ queryKey: meKey }),
    onError: (e) => toast.show(errorMessage(e, language), 'error'),
  });
  const failed = docs.find((d) => d.error);
  const loading = docs.some((d) => d.isPending);

  return (
    <Screen
      scroll
      footer={
        <Footer>
          <Button
            label={t('legal.accept')}
            size="lg"
            fullWidth
            disabled={loading || Boolean(failed) || pending.length === 0}
            loading={accept.isPending}
            onPress={() => accept.mutate()}
            testID="accept-policies"
          />
          <Button
            label={t('profile.logout')}
            variant="ghost"
            size="sm"
            onPress={() => void signOut()}
          />
        </Footer>
      }
    >
      <Col gap={10} style={{ paddingTop: 24 }}>
        <IconBox icon={FileCheck2} tone="p" size="lg" />
        <Text variant="display" accessibilityRole="header">
          {t('legal.acceptTitle')}
        </Text>
        <Text variant="body" color="muted">
          {t('legal.acceptBody')}
        </Text>
      </Col>
      {failed ? (
        <QueryError
          error={failed.error}
          query={{
            refetch: () => docs.forEach((d) => void d.refetch()),
            isFetching: docs.some((d) => d.isFetching),
          }}
        />
      ) : loading ? (
        <SkeletonList rows={3} />
      ) : (
        docs.map((d) =>
          d.data ? (
            <Card key={d.data.id}>
              <PolicyText source={loc(d.data.content, language)} />
            </Card>
          ) : null,
        )
      )}
    </Screen>
  );
}
