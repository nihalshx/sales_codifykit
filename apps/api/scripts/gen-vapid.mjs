#!/usr/bin/env node
// Generates a VAPID key pair for Web Push (free; no third-party service).
//   VAPID_PUBLIC_KEY  → wrangler.jsonc "vars"
//   VAPID_PRIVATE_KEY → `wrangler secret put VAPID_PRIVATE_KEY`
import { webcrypto as crypto } from 'node:crypto';

const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pub = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
console.log(`VAPID_PUBLIC_KEY=${pub}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
