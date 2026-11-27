// ULIDs (Crockford base32): 10 chars of time + 16 chars of randomness.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function ulid(now = Date.now()): string {
  let t = now;
  let time = '';
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const r = new Uint8Array(16);
  crypto.getRandomValues(r);
  let rand = '';
  for (let i = 0; i < 16; i++) rand += ALPHABET[r[i]! % 32];
  return time + rand;
}

export const nowIso = () => new Date().toISOString();
