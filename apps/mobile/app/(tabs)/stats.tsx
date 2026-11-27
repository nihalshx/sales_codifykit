import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { color, fmtTalk, fmtWeekday, istDateTimeToUtc } from '@ck/shared/app';
import { useAuth, useMe } from '../../src/auth';
import { useStats } from '../../src/data';
import { APP_VERSION, GITHUB_REPO } from '../../src/config';
import { enablePush, isStandalone, pushSupported } from '../../src/notifications';
import { Screen } from '../../src/ui/Screen';
import { Mesh } from '../../src/ui/Mesh';
import { T } from '../../src/ui/T';
import { Btn, Card, Loading } from '../../src/ui/kit';
import { useToast } from '../../src/ui/Toast';
import { useUpdateCheck } from '../../src/update';

/** My stats (New style, from the first-draft AppStats layout). */
export default function Stats() {
  const s = useStats();
  const me = useMe();
  const qc = useQueryClient();
  const { logout } = useAuth();
  const toast = useToast();
  const update = useUpdateCheck();
  const [pushState, setPushState] = useState<string | null>(null);
  const d = s.data;
  const max = Math.max(1, ...(d?.days.map((x) => Math.max(x.calls, x.minCalls)) ?? [1]));
  const winRate = d && d.totals.connected ? Math.round((d.totals.won / d.totals.connected) * 100) : 0;
  const ios = me.data?.user.platform === 'ios_pwa';
  const minCalls = d?.days[d.days.length - 1]?.minCalls ?? 10;

  return (
    <Screen refreshing={s.isRefetching} onRefresh={() => void qc.invalidateQueries({ queryKey: ['stats'] })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T size={28} w={500} ls={-0.02} accessibilityRole="header">
          My stats
        </T>
        <T size={13} c={color.muted}>
          This week
        </T>
      </View>
      {s.isPending && <Loading />}
      {d && (
        <>
          <View style={{ borderRadius: 28, padding: 20, flexDirection: 'row', gap: 12, overflow: 'hidden' }}>
            <Mesh variant="hero" />
            <View style={{ flex: 1, gap: 2 }}>
              <T size={13} c={color.inkSoft}>
                Team rank
              </T>
              <T size={52} w={300} ls={-0.03} lh={1.05}>
                {d.rank ? `#${d.rank}` : '–'}
              </T>
              <T size={12} c={color.inkMid}>
                of {d.teamSize} executive{d.teamSize === 1 ? '' : 's'}
              </T>
            </View>
            <View
              style={{
                flex: 1,
                gap: 2,
                backgroundColor: 'rgba(255,255,255,0.7)',
                borderRadius: 20,
                padding: 14,
              }}
            >
              <T size={13} c={color.inkSoft}>
                Target streak
              </T>
              <T size={40} w={300} lh={1.1}>
                {d.streak}
              </T>
              <T size={12} c={color.inkMid}>
                day{d.streak === 1 ? '' : 's'} in a row
              </T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[
              { l: 'Calls', v: String(d.totals.calls) },
              { l: 'Connected', v: String(d.totals.connected) },
              {
                l: ios ? 'Talk time (est.)' : 'Verified talk',
                v: fmtTalk(ios ? d.totals.talkSec : d.totals.talkSecVerified),
              },
              { l: 'Win rate', v: `${winRate}%` },
            ].map((t) => (
              <View
                key={t.l}
                style={{
                  width: '48.6%',
                  backgroundColor: color.surface,
                  borderRadius: 20,
                  padding: 14,
                  gap: 2,
                }}
              >
                <T size={12} c={color.muted}>
                  {t.l}
                </T>
                <T size={26} w={400}>
                  {t.v}
                </T>
              </View>
            ))}
          </View>
          <Card>
            <T size={17} w={500}>
              Calls per day
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140 }}>
              {d.days.map((x) => {
                const hit = x.status === 'hit';
                return (
                  <View
                    key={x.day}
                    style={{ flex: 1, alignItems: 'center', gap: 4 }}
                    accessibilityLabel={`${x.day}: ${x.calls} calls${hit ? ', target hit' : ''}`}
                  >
                    <T size={12} c={color.muted}>
                      {x.calls}
                    </T>
                    <View
                      style={{
                        width: '100%',
                        maxWidth: 36,
                        height: Math.max(6, (x.calls / max) * 100),
                        borderRadius: 10,
                        backgroundColor: hit ? color.ink : color.lavBar,
                      }}
                    />
                    <T size={11} c={color.muted}>
                      {fmtWeekday(istDateTimeToUtc(x.day, '12:00'))}
                    </T>
                  </View>
                );
              })}
            </View>
            <T size={12} c={color.muted}>
              Dark bar = target hit ({minCalls} calls){ios ? ' · iPhone: judged on calls only' : ''}
            </T>
          </Card>
          <Card>
            <T size={17} w={500}>
              My results
            </T>
            {[
              ['Interested', d.totals.interested, color.lavSoft, color.blueDeep],
              ['Meetings', d.totals.meetings, color.mintSoft, color.mintInk],
              ['Won', d.totals.won, color.mint, color.mintInkDeep],
              ['Not interested', d.totals.notInterested, color.redSoft, color.redInk],
            ].map(([l, n, bg, fg]) => (
              <View
                key={l as string}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  backgroundColor: bg as string,
                  borderRadius: 14,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                }}
              >
                <T size={14} w={500} c={fg as string}>
                  {l as string}
                </T>
                <T size={16} w={600} c={fg as string}>
                  {String(n)}
                </T>
              </View>
            ))}
          </Card>
        </>
      )}

      <Card>
        <T size={17} w={500}>
          Account
        </T>
        <T size={14} c={color.inkSoft}>
          {me.data?.user.fullName} · @{me.data?.user.username}
          {me.data?.user.teamName ? ` · ${me.data.user.teamName}` : ''}
        </T>
        {Platform.OS === 'web' && pushSupported() && isStandalone() && (
          <Btn
            label={pushState === 'on' ? 'Notifications are on' : 'Turn on notifications'}
            bg={color.lavSoft}
            fg={color.blueDeep}
            onPress={async () => {
              const r = await enablePush().catch(() => 'unsupported' as const);
              setPushState(r);
              toast(
                r === 'on'
                  ? 'Notifications are on'
                  : r === 'denied'
                    ? 'Notifications are blocked in Settings'
                    : 'Notifications aren’t available here',
                r === 'on' ? 'ok' : 'info',
              );
            }}
          />
        )}
        {update.data?.available && Platform.OS === 'android' && (
          <Btn
            label={`Update to ${update.data.latest}`}
            bg={color.ink}
            fg={color.white}
            onPress={() =>
              void Linking.openURL(update.data!.url ?? `https://github.com/${GITHUB_REPO}/releases/latest`)
            }
          />
        )}
        <Btn
          label="Sign out"
          bg={color.chip}
          onPress={() => void logout().then(() => router.replace('/login'))}
        />
        <T size={12} c={color.muted}>
          Version {APP_VERSION}
        </T>
      </Card>
    </Screen>
  );
}
