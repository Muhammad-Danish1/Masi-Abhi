import { ApiError } from '@masi/api-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import { useState, type ReactNode } from 'react';

function shouldRetry(failureCount: number, error: unknown): boolean {
  // Client errors (validation, auth, not found) won't fix themselves.
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

/** Pauses queries while offline and refetches when the connection returns. */
onlineManager.setEventListener((setOnline) => {
  const subscription = Network.addNetworkStateListener((state) => {
    setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  });
  return () => subscription.remove();
});

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Keep cached screens around for the offline cache (24 h).
        gcTime: 24 * 60 * 60_000,
        retry: shouldRetry,
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
        networkMode: 'offlineFirst',
      },
      mutations: { retry: false, networkMode: 'online' },
    },
  });
}

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'masi.query-cache' });

/**
 * Last-known data survives restarts so screens open instantly (and offline)
 * from cache while fresh data loads. Only successful queries are stored.
 */
export function QueryProvider({
  children,
  persist = true,
}: {
  children: ReactNode;
  persist?: boolean;
}) {
  const [client] = useState(createQueryClient);
  if (!persist) return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: 24 * 60 * 60_000,
        buster: 'v1',
        dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === 'success' },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
