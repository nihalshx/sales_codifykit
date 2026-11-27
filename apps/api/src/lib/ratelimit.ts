import { ApiError } from './errors';

/**
 * Fixed-window rate limit kept in D1 (one query). Throws 429 when `limit` is exceeded
 * within `windowSec`.
 */
export async function rateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSec: number,
): Promise<void> {
  const now = Date.now();
  const windowStart = new Date(now - windowSec * 1000).toISOString();
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, count, window_start) VALUES (?1, 1, ?2)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start < ?3 THEN 1 ELSE rate_limits.count + 1 END,
         window_start = CASE WHEN rate_limits.window_start < ?3 THEN ?2 ELSE rate_limits.window_start END
       RETURNING count, window_start`,
    )
    .bind(key, new Date(now).toISOString(), windowStart)
    .first<{ count: number; window_start: string }>();
  if (row && row.count > limit) {
    const retry = Math.max(1, Math.ceil((Date.parse(row.window_start) + windowSec * 1000 - now) / 1000));
    throw new ApiError(
      429,
      'rate_limited',
      `Too many attempts. Try again in ${Math.ceil(retry / 60)} min.`,
      undefined,
      { 'Retry-After': String(retry) },
    );
  }
}
