import { Hono } from 'hono';
import { appLogSchema } from '@ck/shared';
import type { AppEnv } from '../env';
import { body, clientIp } from '../lib/http';
import { rateLimit } from '../lib/ratelimit';

const appRoutes = new Hono<AppEnv>();

/** Latest Android release (GitHub Releases), cached. Public: no personal data. */
appRoutes.get('/version', async (c) => {
  const repo = c.env.GITHUB_REPO;
  if (!repo) return c.json({ version: null, url: null });
  const cacheKey = new Request(`https://cache.internal/app-version/${repo}`);
  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(cacheKey);
  if (hit) return c.json(await hit.json());
  let body: { version: string | null; url: string | null } = { version: null, url: null };
  try {
    body = (await fromRedirect(repo)) ?? (await fromApi(repo)) ?? body;
  } catch {
    /* offline: keep "no release" */
  }
  await cache.put(
    cacheKey,
    // a found release is cached for an hour; "none yet" only for 5 minutes, so a new release shows up quickly
    new Response(JSON.stringify(body), {
      headers: { 'cache-control': `max-age=${body.version ? 3600 : 300}` },
    }),
  );
  return c.json(body);
});

/**
 * Crash and slow-start reports from the phone app, so problems on real phones are visible without a
 * cable. Public (a crash can happen before sign-in), rate-limited per IP, written only to the Worker
 * log (Cloudflare → Workers → codifykit-sales-api → Logs). Nothing is stored in the database.
 */
appRoutes.post('/log', async (c) => {
  await rateLimit(c.env.DB, `applog:${clientIp(c)}`, 20, 10 * 60);
  const entry = await body(c, appLogSchema);
  console.warn(JSON.stringify({ event: 'app_log', ...entry }));
  return c.body(null, 204);
});

const APK = 'codifykit-sales.apk';

/**
 * github.com/<repo>/releases/latest redirects to …/releases/tag/<tag>. Unlike api.github.com, this
 * isn't limited per IP address, which matters because Workers share their outgoing addresses.
 */
async function fromRedirect(repo: string): Promise<{ version: string; url: string } | null> {
  const r = await fetch(`https://github.com/${repo}/releases/latest`, {
    method: 'HEAD',
    redirect: 'manual',
    headers: { 'user-agent': 'codifykit-sales' },
  });
  const m = /\/releases\/tag\/([^/?#]+)$/.exec(r.headers.get('location') ?? '');
  if (!m) return null;
  return {
    version: decodeURIComponent(m[1]!).replace(/^v/, ''),
    url: `https://github.com/${repo}/releases/latest/download/${APK}`,
  };
}

async function fromApi(repo: string): Promise<{ version: string | null; url: string | null } | null> {
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { 'user-agent': 'codifykit-sales', accept: 'application/vnd.github+json' },
  });
  if (!r.ok) return null;
  const j = (await r.json()) as {
    tag_name?: string;
    html_url?: string;
    assets?: Array<{ name: string; browser_download_url: string }>;
  };
  const apk = j.assets?.find((a) => a.name === APK) ?? j.assets?.find((a) => a.name.endsWith('.apk'));
  return {
    version: j.tag_name?.replace(/^v/, '') ?? null,
    url: apk?.browser_download_url ?? j.html_url ?? null,
  };
}

export default appRoutes;
