import type { Env } from '../env';

export interface PushMessage {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/** Filled in Phase 5 (Expo push + Web Push). */
export async function sendPushToUsers(env: Env, msgs: PushMessage[]): Promise<void> {
  void env;
  void msgs;
}
