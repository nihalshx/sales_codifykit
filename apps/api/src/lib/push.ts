import type { Env } from '../env';
import { all, chunk, run } from './db';
import { sendWebPush, type PushSubscriptionJSON } from './webpush';

export interface PushMessage {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

const MAX_WEB_PUSHES = 40; // stay well inside the free plan's 50 outbound requests per invocation

/**
 * Delivers messages to every device of the users: Expo push (Android) in batches of 100,
 * Web Push (iPhone web app) one request each. Dead tokens are removed.
 */
export async function sendPushToUsers(
  env: Env,
  msgs: PushMessage[],
  opts: { only?: 'expo' | 'webpush' } = {},
): Promise<{ expo: number; web: number }> {
  const ids = [...new Set(msgs.map((m) => m.userId))];
  if (!ids.length) return { expo: 0, web: 0 };
  const tokens = await all<{ id: string; user_id: string; kind: 'expo' | 'webpush'; token: string }>(
    env.DB,
    `SELECT id, user_id, kind, token FROM push_tokens WHERE user_id IN (SELECT value FROM json_each(?)) ${opts.only ? 'AND kind = ?' : ''}`,
    JSON.stringify(ids),
    ...(opts.only ? [opts.only] : []),
  );
  const dead: string[] = [];
  let expoSent = 0;
  let webSent = 0;

  const expo = tokens.filter((t) => t.kind === 'expo');
  const expoMsgs = msgs.flatMap((m) =>
    expo
      .filter((t) => t.user_id === m.userId)
      .map((t) => ({
        tokenId: t.id,
        msg: {
          to: t.token,
          title: m.title,
          body: m.body,
          data: m.data ?? {},
          sound: 'default',
          channelId: 'default',
          priority: 'high',
        },
      })),
  );
  for (const part of chunk(expoMsgs, 100)) {
    try {
      const r = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(part.map((p) => p.msg)),
      });
      const j = (await r.json().catch(() => null)) as {
        data?: Array<{ status: string; details?: { error?: string } }>;
      } | null;
      j?.data?.forEach((d, i) => {
        if (d.status === 'ok') expoSent++;
        else if (d.details?.error === 'DeviceNotRegistered') dead.push(part[i]!.tokenId);
      });
    } catch (e) {
      console.error('expo push failed', e);
    }
  }

  const vapid =
    env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
      ? {
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
          subject: env.VAPID_SUBJECT || 'mailto:admin@example.com',
        }
      : null;
  if (vapid) {
    const web = tokens.filter((t) => t.kind === 'webpush');
    let budget = MAX_WEB_PUSHES;
    for (const m of msgs) {
      for (const t of web.filter((x) => x.user_id === m.userId)) {
        if (budget-- <= 0) break;
        try {
          const sub = JSON.parse(t.token) as PushSubscriptionJSON;
          const status = await sendWebPush(sub, { title: m.title, body: m.body, data: m.data ?? {} }, vapid);
          if (status === 404 || status === 410) dead.push(t.id);
          else if (status < 300) webSent++;
        } catch (e) {
          console.error('web push failed', e);
        }
      }
    }
  }
  if (dead.length)
    await run(
      env.DB,
      'DELETE FROM push_tokens WHERE id IN (SELECT value FROM json_each(?))',
      JSON.stringify(dead),
    );
  return { expo: expoSent, web: webSent };
}
