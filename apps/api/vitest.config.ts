import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url)));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            ENVIRONMENT: 'test',
            TEST_MIGRATIONS: migrations,
            VAPID_PUBLIC_KEY: '',
            // ignore a developer's .dev.vars
            TURNSTILE_SECRET: '',
            DATA_KEY: '',
            VAPID_PRIVATE_KEY: '',
          },
        },
      }),
    ],
    test: { setupFiles: ['./test/setup.ts'], testTimeout: 30_000 },
  };
});
