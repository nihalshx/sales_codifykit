import { SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seed } from './helpers';

describe('app version (Android update check)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the newest release from the github.com redirect, not the rate-limited API', async () => {
    const real = globalThis.fetch;
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://github.com/')) {
        calls.push(url);
        return new Response(null, {
          status: 302,
          headers: { location: 'https://github.com/nihalshx/sales_codifykit_Releases/releases/tag/v1.2.3' },
        });
      }
      if (url.startsWith('https://api.github.com/')) {
        calls.push(url);
        return new Response('rate limited', { status: 403 });
      }
      return real(input, init);
    });

    const r = await SELF.fetch('https://sales.example.com/api/app/version');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      version: '1.2.3',
      url: 'https://github.com/nihalshx/sales_codifykit_Releases/releases/latest/download/codifykit-sales.apk',
    });
    expect(calls).toEqual(['https://github.com/nihalshx/sales_codifykit_Releases/releases/latest']);
  });
});

describe('app log (diagnostics from phones)', () => {
  const entry = {
    kind: 'js_error',
    message: 'TypeError: x is undefined',
    stack: 'at Splash',
    fatal: true,
    appVersion: '1.0.3',
    platform: 'android',
    os: '34',
    device: 'Pixel 7',
    ms: 1200,
  };
  const send = (b: unknown, ip = '203.0.113.9') =>
    SELF.fetch('https://sales.example.com/api/app/log', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
      body: JSON.stringify(b),
    });

  it('accepts a report without signing in and logs it', async () => {
    await seed();
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await send(entry);
    expect(r.status).toBe(204);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('"event":"app_log"'));
  });

  it('rejects malformed or oversized reports', async () => {
    await seed();
    expect((await send({ ...entry, kind: 'anything' }, '203.0.113.10')).status).toBe(400);
    expect((await send({ ...entry, message: 'x'.repeat(600) }, '203.0.113.10')).status).toBe(400);
  });

  it('limits how often one address can report', async () => {
    await seed();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await send(entry, '203.0.113.11')).status;
    expect(last).toBe(429);
  });
});
