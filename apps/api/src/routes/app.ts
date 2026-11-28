import { Hono } from 'hono';
import type { AppEnv } from '../env';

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
    const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { 'user-agent': 'codifykit-sales', accept: 'application/vnd.github+json' },
    });
    if (r.ok) {
      const j = (await r.json()) as {
        tag_name?: string;
        html_url?: string;
        assets?: Array<{ name: string; browser_download_url: string }>;
      };
      const apk = j.assets?.find((a) => a.name.endsWith('.apk'));
      body = {
        version: j.tag_name?.replace(/^v/, '') ?? null,
        url: apk?.browser_download_url ?? j.html_url ?? null,
      };
    }
  } catch {
    /* offline or rate limited */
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

export default appRoutes;
