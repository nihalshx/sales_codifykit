import type { Platform, Role } from '@ck/shared';

export interface Env {
  DB: D1Database;
  ENVIRONMENT: 'production' | 'development' | 'test' | string;
  TURNSTILE_SECRET?: string;
  /** base64 32-byte key for encrypting 2FA secrets */
  DATA_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  RESEND_API_KEY?: string;
  SUMMARY_FROM_EMAIL?: string;
  EXPO_ACCESS_TOKEN?: string;
  GITHUB_REPO?: string;
  /** set to "false" only for local demos; production always requires 2FA for admin/head */
  REQUIRE_TOTP?: string;
}

export interface AuthUser {
  id: string;
  orgId: string;
  teamId: string | null;
  role: Role;
  fullName: string;
  username: string;
  platform: Platform | null;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  consentedAt: string | null;
  sessionId: string;
  sessionKind: 'web' | 'app';
}

export type AppEnv = {
  Bindings: Env;
  Variables: { user: AuthUser; requestId: string };
};

export const isProd = (env: Env) => env.ENVIRONMENT === 'production';
