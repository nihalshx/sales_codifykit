import { SELF } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
