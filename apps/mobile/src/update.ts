import { Platform } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { get } from './api';
import { APP_VERSION } from './config';

const newer = (a: string, b: string) => {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
};

/** In-app "update available" check against the latest GitHub release (§8.4). */
export function useUpdateCheck() {
  return useQuery({
    queryKey: ['appVersion'],
    enabled: Platform.OS === 'android',
    staleTime: 6 * 3600_000,
    queryFn: async () => {
      const r = await get<{ version: string | null; url: string | null }>('/app/version');
      return { available: !!r.version && newer(r.version, APP_VERSION), latest: r.version, url: r.url };
    },
  });
}
