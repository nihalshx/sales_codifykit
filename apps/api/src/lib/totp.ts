// RFC 6238 TOTP (30 s steps, 6 digits, HMAC-SHA1) using WebCrypto.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Uint8Array {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export async function hotp(secret: Uint8Array, counter: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    secret as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const off = mac[mac.length - 1]! & 0xf;
  const bin =
    ((mac[off]! & 0x7f) << 24) |
    ((mac[off + 1]! & 0xff) << 16) |
    ((mac[off + 2]! & 0xff) << 8) |
    (mac[off + 3]! & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

export const totpCounter = (nowMs: number) => Math.floor(nowMs / 1000 / 30);

/** Returns the matched counter (±1 step for clock drift) or null. */
export async function verifyTotp(
  secretB32: string,
  code: string,
  nowMs = Date.now(),
  lastCounter: number | null = null,
): Promise<number | null> {
  const secret = base32Decode(secretB32);
  const c = totpCounter(nowMs);
  for (const d of [0, -1, 1]) {
    const ctr = c + d;
    if (lastCounter != null && ctr <= lastCounter) continue; // replay
    if ((await hotp(secret, ctr)) === code) return ctr;
  }
  return null;
}

export function otpauthUrl(secretB32: string, account: string, issuer = 'Codifykit Sales'): string {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
