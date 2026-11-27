import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type {
  ExecStats,
  FollowUpsResponse,
  LeadCounts,
  LeadDetail,
  LeadListResponse,
  NotificationItem,
} from '@ck/shared/app';
import { get } from './api';

const qs = (p: Record<string, string | number | undefined>) => {
  const s = Object.entries(p)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return s ? `?${s}` : '';
};

export function useMyLeads(f: { status?: string; q?: string; sort?: string }) {
  return useInfiniteQuery({
    queryKey: ['leads', f],
    queryFn: ({ pageParam }) => get<LeadListResponse>(`/leads${qs({ ...f, limit: 30, cursor: pageParam })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
}

export const useLeadCounts = () =>
  useQuery({ queryKey: ['leadCounts'], queryFn: () => get<LeadCounts>('/leads/counts') });
export const useLead = (id: string) =>
  useQuery({ queryKey: ['lead', id], queryFn: () => get<LeadDetail>(`/leads/${id}`) });
export const useFollowUps = () =>
  useQuery({
    queryKey: ['followups'],
    queryFn: () => get<FollowUpsResponse>('/follow-ups'),
    refetchInterval: 60_000,
  });
export const useStats = () =>
  useQuery({ queryKey: ['stats'], queryFn: () => get<ExecStats>('/stats/me?range=week') });
export const useNotifications = (enabled: boolean) =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: () => get<{ items: NotificationItem[] }>('/notifications?limit=30'),
    enabled,
  });
export const useNextLead = () =>
  useQuery({
    queryKey: ['nextLead'],
    queryFn: () =>
      get<LeadListResponse>('/leads?status=new,call_back,no_answer,interested&limit=1&sort=score'),
  });
