// WebCrypto helpers. PBKDF2-SHA256 with 100,000 iterations and a 16-byte salt (CLAUDE.md rule 4).
const enc = new TextEncoder();

export const PBKDF2_ITERATIONS = 100_000;

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export function b64url(bytes: Uint8Array | ArrayBuffer): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function fromB64(s: string): Uint8Array {
  return fromB64url(s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
}

export function hex(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(input)));
}

/** Constant-time comparison of two equal-length strings. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function hashPassword(
  password: string,
  saltB64?: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = saltB64 ? fromB64url(saltB64) : randomBytes(16);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return { hash: b64url(bits), salt: b64url(salt), iterations };
}

export async function verifyPassword(
  password: string,
  hash: string,
  salt: string,
  iterations: number,
): Promise<boolean> {
  const h = await hashPassword(password, salt, iterations);
  return safeEqual(h.hash, hash);
}

/** Session token: 32 random bytes. Only the SHA-256 hash is stored. */
export function newToken(): string {
  return b64url(randomBytes(32));
}

const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** One-time temporary password, format XXX-XXX-XXX. */
export function tempPassword(): string {
  const b = randomBytes(9);
  let s = '';
  for (let i = 0; i < 9; i++) {
    s += TEMP_ALPHABET[b[i]! % TEMP_ALPHABET.length];
    if (i === 2 || i === 5) s += '-';
  }
  return s;
}

const DEV_KEY = 'ZGV2LW9ubHkta2V5LWRvLW5vdC11c2UtaW4tcHJvZCE='; // 32 bytes, dev/test only

async function dataKey(raw: string | undefined, prod: boolean): Promise<CryptoKey> {
  if (!raw && prod) throw new Error('DATA_KEY secret is not set');
  const bytes = fromB64(raw || DEV_KEY);
  if (bytes.length !== 32) throw new Error('DATA_KEY must be 32 bytes (base64)');
  return crypto.subtle.importKey('raw', bytes as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** AES-256-GCM encryption for secrets at rest (2FA secrets). Output: iv.ciphertext (base64url). */
export async function encryptSecret(
  plain: string,
  rawKey: string | undefined,
  prod: boolean,
): Promise<string> {
  const key = await dataKey(rawKey, prod);
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, enc.encode(plain));
  return `${b64url(iv)}.${b64url(ct)}`;
}

export async function decryptSecret(
  blob: string,
  rawKey: string | undefined,
  prod: boolean,
): Promise<string> {
  const [ivS, ctS] = blob.split('.');
  if (!ivS || !ctS) throw new Error('Bad secret format');
  const key = await dataKey(rawKey, prod);
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64url(ivS) as BufferSource },
    key,
    fromB64url(ctS) as BufferSource,
  );
  return new TextDecoder().decode(pt);
}
