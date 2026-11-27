import { describe, expect, it } from 'vitest';
import { b64url, fromB64url } from '../src/lib/crypto';
import { encryptPayload, vapidAuthHeader } from '../src/lib/webpush';

const enc = new TextEncoder();

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) {
  const k = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource },
      k,
      n * 8,
    ),
  );
}

describe('Web Push', () => {
  it('encrypts a payload the browser can decrypt (RFC 8291 round trip)', async () => {
    // the "browser" side
    const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    const uaPub = new Uint8Array((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer);
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const sub = { endpoint: 'https://push.example/x', keys: { p256dh: b64url(uaPub), auth: b64url(auth) } };
    const body = await encryptPayload(sub, enc.encode('{"title":"Hi"}'));
    // parse header
    const salt = body.slice(0, 16);
    const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
    const idlen = body[20]!;
    const asPub = body.slice(21, 21 + idlen);
    const ct = body.slice(21 + idlen);
    expect(rs).toBe(4096);
    expect(idlen).toBe(65);
    const asKey = await crypto.subtle.importKey(
      'raw',
      asPub as BufferSource,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const ecdh = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: asKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
        ua.privateKey,
        256,
      ),
    );
    const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPub, ...asPub]);
    const ikm = await hkdf(auth, ecdh, info, 32);
    const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
    const k = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, k, ct as BufferSource),
    );
    expect(plain[plain.length - 1]).toBe(2);
    expect(new TextDecoder().decode(plain.slice(0, -1))).toBe('{"title":"Hi"}');
  });

  it('signs a VAPID JWT that verifies with the public key', async () => {
    const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
    const pub = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
    const h = await vapidAuthHeader('https://web.push.apple.com/abc', {
      publicKey: b64url(pub),
      privateKey: jwk.d!,
      subject: 'mailto:a@b.c',
    });
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(m[2]!)));
    expect(claims.aud).toBe('https://web.push.apple.com');
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      kp.publicKey,
      fromB64url(m[3]!) as BufferSource,
      enc.encode(`${m[1]}.${m[2]}`),
    );
    expect(ok).toBe(true);
  });
});
