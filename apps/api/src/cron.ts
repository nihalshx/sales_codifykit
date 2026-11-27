import type { Env } from './env';

/** Scheduled jobs (BUILD_PLAN §7). Filled in Phase 5. */
export async function runCron(cron: string, env: Env, now: Date): Promise<void> {
  void env;
  void now;
  console.info('cron', cron);
}
