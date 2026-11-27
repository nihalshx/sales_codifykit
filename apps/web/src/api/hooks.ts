import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { MeResponse } from '@ck/shared';
import { get, HttpError } from './client';

export const keys = {
  me: ['me'] as const,
  users: (p?: object) => ['users', p ?? {}] as const,
  user: (id: string) => ['user', id] as const,
  teams: ['teams'] as const,
  settings: ['settings'] as const,
  live: ['live'] as const,
};

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: () => get<MeResponse>('/me'),
    retry: (n, e) => !(e instanceof HttpError && e.status === 401) && n < 2,
    staleTime: 30_000,
  });
}

/** Mutation that invalidates the given query keys on success. */
export function useAction<TVars, TRes>(fn: (v: TVars) => Promise<TRes>, invalidate: QueryKey[] = []) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k }))),
  });
}
