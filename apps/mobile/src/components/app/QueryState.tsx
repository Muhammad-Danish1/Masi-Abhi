import { Phone } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { Card, IconBox, ListItem, SkeletonList } from '@/components/ui';
import { ErrorState } from '@/components/ui/States';
import { env } from '@/lib/env';
import { errorKind } from '@/lib/errors';
import { useI18n } from '@/providers/i18n';

interface QueryLike<T> {
  data: T | undefined;
  error: unknown;
  isPending: boolean;
  isFetching: boolean;
  refetch: () => unknown;
}

/**
 * Loading → skeleton, failure with nothing cached → error with retry
 * (c-offline when there is no internet), otherwise the content. Cached data
 * keeps showing when a refresh fails; the offline banner explains why.
 */
export function QueryState<T>({
  query,
  skeleton,
  children,
}: {
  query: QueryLike<T>;
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) return <QueryError error={query.error} query={query} />;
  return <>{skeleton ?? <SkeletonList />}</>;
}

export function QueryError({
  error,
  query,
}: {
  error: unknown;
  query: Pick<QueryLike<unknown>, 'refetch' | 'isFetching'>;
}) {
  const { t } = useI18n();
  const offline = errorKind(error) === 'offline';
  return (
    <View>
      <ErrorState error={error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      {offline ? (
        <Card padding={0}>
          <ListItem
            leading={<IconBox icon={Phone} tone="p" size="md" />}
            title={t('offlineScreen.urgent')}
            subtitle={t('offlineScreen.urgentSub')}
            onPress={() => void Linking.openURL(`tel:${env.helpline}`)}
            testID="call-helpline"
          />
        </Card>
      ) : null}
    </View>
  );
}
