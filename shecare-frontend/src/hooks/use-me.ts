'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { MeResponse, ModuleKey } from 'shecare-shared';
import { api } from '@/lib/api';

export const meKey = ['me'] as const;

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: () => api.get<MeResponse>('/me'), staleTime: 60_000 });
}

export function useModuleEnabled(m: ModuleKey) {
  const me = useMe();
  return me.data?.modules[m] ?? false;
}

export function useRefreshMe() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: meKey });
}
