import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { LeadCounts, LeadDetail, LeadListResponse, TeamRow, UserRow } from '@ck/shared';
import { get, qs } from './client';

export interface LeadFilters {
  status?: string;
  assignee?: string;
  teamId?: string;
  q?: string;
  area?: string;
  category?: string;
  minScore?: number;
  sort?: 'score' | 'recent' | 'name';
}

export function useLeads(f: LeadFilters, limit = 50) {
  return useInfiniteQuery({
    queryKey: ['leads', f, limit],
    queryFn: ({ pageParam }) => get<LeadListResponse>(`/leads${qs({ ...f, limit, cursor: pageParam })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useLeadCounts(f: Omit<LeadFilters, 'status' | 'sort'> = {}) {
  return useQuery({
    queryKey: ['leadCounts', f],
    queryFn: () => get<LeadCounts>(`/leads/counts${qs({ ...f })}`),
  });
}

export function useLead(id: string | null) {
  return useQuery({ queryKey: ['lead', id], queryFn: () => get<LeadDetail>(`/leads/${id}`), enabled: !!id });
}

export function useFacets() {
  return useQuery({
    queryKey: ['facets'],
    queryFn: () =>
      get<{ areas: Array<{ v: string; n: number }>; categories: Array<{ v: string; n: number }> }>(
        '/leads/facets',
      ),
    staleTime: 60_000,
  });
}

export function useUsers(p: { role?: string; teamId?: string; includeInactive?: boolean } = {}) {
  return useQuery({
    queryKey: ['users', p],
    queryFn: () =>
      get<{ items: UserRow[] }>(
        `/users${qs({ role: p.role, teamId: p.teamId, includeInactive: p.includeInactive ? '1' : undefined, limit: 500 })}`,
      ),
  });
}

export function useTeams() {
  return useQuery({
    queryKey: ['teams'],
    queryFn: () => get<{ items: TeamRow[] }>('/teams'),
    staleTime: 60_000,
  });
}
