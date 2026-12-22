import type { ReactNode } from 'react';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { isWriteBlocked } from '@/shared/auth/access';
import { AntdApp, ConfigProvider, antdViVN } from '@/shared/ui';
import { appTheme } from './theme';

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onMutate: (_variables, mutation) => {
      if (!mutation.meta?.always && isWriteBlocked())
        throw new Error('Bạn chỉ có quyền xem phần này.');
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: false,
    },
  },
});

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider locale={antdViVN} theme={appTheme}>
      <AntdApp style={{ height: '100%' }}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </AntdApp>
    </ConfigProvider>
  );
}
