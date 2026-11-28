import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { anon, loginApp, loginWeb, PASSWORD, seed, totpNow } from './helpers';
import { hotp, totpCounter, base32Decode } from '../src/lib/totp';

describe('Phase 1 acceptance', () => {
  it('admin signs in with 2FA, creates a head; head creates an exec; exec is bound to one phone', async () => {
    const s = await seed();
    // Admin with 2FA
    const admin = await loginWeb(s.admin.username, { as: 'admin' });
    expect(admin.res.status).toBe(200);
    expect(admin.res.headers.get('set-cookie')).toMatch(
      /__Host-ck_session=.+HttpOnly.+Secure.+SameSite=Strict/i,
    );
    expect(admin.body.token).toBeUndefined(); // web uses the cookie only

    // Admin creates a head in Team South
    const created = await admin.client.json('POST', '/users', {
      fullName: 'Meera Head',
      username: 'meera.head',
      role: 'head',
      teamId: s.teams.south,
    });
    expect(created.status).toBe(201);
    expect(created.body.tempPassword).toMatch(/^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);

    // New head: must change the temporary password, then set up 2FA, before anything else
    const first = await anon().req('POST', '/auth/login', {
      username: 'meera.head',
      password: created.body.tempPassword,
      platform: 'web',
    });
    expect(first.status).toBe(200);
    const headCookie = (first.headers.get('set-cookie') ?? '').split(';')[0]!;
    const headReq = (m: string, p: string, b?: unknown) =>
      anon().req(m, p, b, { cookie: headCookie, origin: 'https://sales.example.com' });
    expect((await headReq('GET', '/users')).status).toBe(403);
    expect(
      (
        await headReq('POST', '/auth/change-password', {
          currentPassword: created.body.tempPassword,
          newPassword: 'Brand-new-pass-9',
        })
      ).status,
    ).toBe(200);
    const blocked = await headReq('GET', '/users');
    expect(((await blocked.json()) as any).error.code).toBe('totp_setup_required');
    const setup = (await (await headReq('POST', '/auth/totp/setup')).json()) as any;
    expect(setup.otpauthUrl).toContain('otpauth://totp/');
    const code = await hotp(base32Decode(setup.secret), totpCounter(Date.now()));
    expect((await headReq('POST', '/auth/totp/verify', { code })).status).toBe(200);

    // Head creates an executive (only executives, only in their own team)
    const exec = (await (
      await headReq('POST', '/users', { fullName: 'Arjun R.', username: 'arjun.r', role: 'exec' })
    ).json()) as any;
    expect(exec.user.teamId).toBe(s.teams.south);
    expect(
      (await headReq('POST', '/users', { fullName: 'X Y', username: 'xy.head', role: 'head' })).status,
    ).toBe(403);

    // Exec: first login on device A binds the phone
    const a = await anon().req('POST', '/auth/login', {
      username: 'arjun.r',
      password: exec.tempPassword,
      platform: 'android',
      deviceId: 'device-A-aaaaaaaa',
    });
    expect(a.status).toBe(200);
    const token = ((await a.json()) as any).token as string;
    expect(token.length).toBeGreaterThan(40);
    // …and is rejected on device B until it's unlinked
    const b = await anon().req('POST', '/auth/login', {
      username: 'arjun.r',
      password: exec.tempPassword,
      platform: 'android',
      deviceId: 'device-B-bbbbbbbb',
    });
    expect(b.status).toBe(403);
    expect(((await b.json()) as any).error.code).toBe('device_mismatch');

    expect((await headReq('POST', `/users/${exec.user.id}/unlink-device`)).status).toBe(200);
    const b2 = await anon().req('POST', '/auth/login', {
      username: 'arjun.r',
      password: exec.tempPassword,
      platform: 'android',
      deviceId: 'device-B-bbbbbbbb',
    });
    expect(b2.status).toBe(200);
    // the old phone's session was revoked by the unlink
    const old = await anon().req('GET', '/me', undefined, { authorization: `Bearer ${token}` });
    expect(old.status).toBe(401);
  });

  it('a head cannot reach another team’s people', async () => {
    const s = await seed();
    const north = await loginWeb(s.heads.north.username, { as: 'head' });
    const list = await north.client.json('GET', '/users');
    const ids = list.body.items.map((u: any) => u.id);
    expect(ids).toContain(s.execs.priya.id);
    expect(ids).not.toContain(s.execs.neha.id);
    expect(ids).not.toContain(s.heads.south.id);
    expect(ids).not.toContain(s.admin.id);
    // direct access is a 404 (nothing leaks)
    expect((await north.client.req('GET', `/users/${s.execs.neha.id}`)).status).toBe(404);
    expect((await north.client.req('POST', `/users/${s.execs.neha.id}/reset-password`)).status).toBe(404);
    expect((await north.client.req('POST', `/users/${s.execs.neha.id}/unlink-device`)).status).toBe(404);
    expect((await north.client.req('PATCH', `/users/${s.execs.neha.id}`, { isActive: false })).status).toBe(
      404,
    );
    // can't manage another head even in scope, or move people between teams
    expect(
      (await north.client.req('PATCH', `/users/${s.execs.priya.id}`, { teamId: s.teams.south })).status,
    ).toBe(403);
    expect((await north.client.req('PATCH', `/users/${s.execs.priya.id}`, { role: 'head' })).status).toBe(
      403,
    );
    // teams: only their own
    const teams = await north.client.json('GET', '/teams');
    expect(teams.body.items.map((t: any) => t.id)).toEqual([s.teams.north]);
    expect((await north.client.req('POST', '/teams', { name: 'Hack' })).status).toBe(403);
    expect((await north.client.req('GET', '/settings')).status).toBe(403);
    expect((await north.client.req('GET', '/audit')).status).toBe(403);
  });

  it('admin sees everyone; reset password returns a one-time temp password and forces a change', async () => {
    const s = await seed();
    const admin = await loginWeb(s.admin.username);
    const list = await admin.client.json('GET', '/users');
    expect(list.body.items).toHaveLength(7);
    const r = await admin.client.json('POST', `/users/${s.execs.neha.id}/reset-password`);
    expect(r.body.tempPassword).toMatch(/^\w{3}-\w{3}-\w{3}$/);
    const u = await admin.client.json('GET', `/users/${s.execs.neha.id}`);
    expect(u.body.mustChangePassword).toBe(true);
    const audit = await admin.client.json('GET', '/audit?action=user.password_reset');
    expect(audit.body.items[0].targetId).toBe(s.execs.neha.id);
  });
});

describe('login security', () => {
  it('locks the account after 5 wrong passwords', async () => {
    const s = await seed();
    for (let i = 0; i < 4; i++) {
      const r = await anon().req('POST', '/auth/login', {
        username: s.execs.rahul.username,
        password: 'wrong-pass-1',
        platform: 'android',
        deviceId: 'device-A-123456',
      });
      expect(r.status).toBe(401);
    }
    const fifth = await anon().req('POST', '/auth/login', {
      username: s.execs.rahul.username,
      password: 'wrong-pass-1',
      platform: 'android',
      deviceId: 'device-A-123456',
    });
    expect(fifth.status).toBe(423);
    // even the right password is refused while locked
    const right = await anon().req('POST', '/auth/login', {
      username: s.execs.rahul.username,
      password: PASSWORD,
      platform: 'android',
      deviceId: 'device-A-123456',
    });
    expect(right.status).toBe(423);
  });

  it('keeps executives off the website and admins off the app', async () => {
    const s = await seed();
    const e = await anon().json('POST', '/auth/login', {
      username: s.execs.priya.username,
      password: PASSWORD,
      platform: 'web',
    });
    expect(e.body.error.code).toBe('use_app');
    const a = await anon().json('POST', '/auth/login', {
      username: s.admin.username,
      password: PASSWORD,
      platform: 'android',
      deviceId: 'device-A-123456',
    });
    expect(a.body.error.code).toBe('use_website');
  });

  it('needs the 2FA code and rejects a replayed one', async () => {
    const s = await seed();
    const no = await loginWeb(s.heads.south.username, { totp: false });
    expect(no.body.error.code).toBe('totp_required');
    const code = await totpNow();
    const ok = await anon().req('POST', '/auth/login', {
      username: s.heads.south.username,
      password: PASSWORD,
      platform: 'web',
      totp: code,
    });
    expect(ok.status).toBe(200);
    const replay = await anon().json('POST', '/auth/login', {
      username: s.heads.south.username,
      password: PASSWORD,
      platform: 'web',
      totp: code,
    });
    expect(replay.body.error.code).toBe('totp_invalid');
  });

  it('blocks cross-site cookie requests (CSRF)', async () => {
    const s = await seed();
    const admin = await loginWeb(s.admin.username);
    const r = await admin.client.req(
      'POST',
      '/users',
      { fullName: 'Evil Eve', username: 'evil.eve', role: 'exec' },
      { origin: 'https://evil.example' },
    );
    expect(r.status).toBe(403);
    const r2 = await admin.client.req(
      'POST',
      '/users',
      { fullName: 'Evil Eve', username: 'evil.eve', role: 'exec' },
      { origin: '' },
    );
    expect(r2.status).toBe(403);
  });

  it('refuses oversized sign-in requests before reading them', async () => {
    await seed();
    const r = await anon().req('POST', '/auth/login', { username: 'admin', password: 'x'.repeat(20 * 1024) });
    expect(r.status).toBe(413);
  });

  it('only stores a hash of session tokens', async () => {
    const s = await seed();
    const { body } = await loginApp(s.execs.priya.username);
    const row = await env.DB.prepare('SELECT token_hash FROM sessions WHERE user_id = ?')
      .bind(s.execs.priya.id)
      .first<{ token_hash: string }>();
    expect(row!.token_hash).not.toBe(body.token);
    expect(row!.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('executives must accept the tracking notice first', async () => {
    const s = await seed();
    await env.DB.prepare('UPDATE users SET consented_at = NULL WHERE id = ?').bind(s.execs.vikram.id).run();
    const { client } = await loginApp(s.execs.vikram.username);
    const me = await client.json('GET', '/me');
    expect(me.body.user.needsConsent).toBe(true);
    expect((await client.json('POST', '/me/consent', { accepted: true })).status).toBe(200);
    const me2 = await client.json('GET', '/me');
    expect(me2.body.user.needsConsent).toBe(false);
    expect(me2.body.today.target.minCalls).toBe(10);
  });

  it('logout revokes the session', async () => {
    const s = await seed();
    const { client } = await loginApp(s.execs.priya.username);
    expect((await client.req('POST', '/auth/logout')).status).toBe(200);
    expect((await client.req('GET', '/me')).status).toBe(401);
  });
});
