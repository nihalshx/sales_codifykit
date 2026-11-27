import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  color,
  firstName,
  fmtDayLabel,
  fmtTalk,
  fmtTime,
  greeting,
  TARGET_STATUS_LABEL,
  type FollowUpItem,
} from '@ck/shared/app';
import { useMe } from '../../src/auth';
import { useFollowUps, useNextLead } from '../../src/data';
import { Screen } from '../../src/ui/Screen';
import { Mesh } from '../../src/ui/Mesh';
import { T } from '../../src/ui/T';
import { Avatar, CircleBtn, Empty, Loading, PrimaryButton } from '../../src/ui/kit';
import { IconArrow, IconBell } from '../../src/ui/icons';
import { NotificationsSheet } from '../../src/ui/NotificationsSheet';
import { PushPrompt } from '../../src/ui/PushPrompt';

const STATUS_FG: Record<string, string> = {
  on_track: color.mintInk,
  hit: color.mintInk,
  behind: color.amberInk,
  close: color.amberInk,
  missed: color.redInk,
};

function FuRow({ f }: { f: FollowUpItem }) {
  const missed = f.missed;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${f.businessName}, ${missed ? 'missed' : 'due'} ${fmtTime(f.dueAt)}`}
      onPress={() => router.push(`/lead/${f.leadId}`)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 10,
        borderRadius: 18,
        backgroundColor: color.surface2,
      }}
    >
      <View
        style={{
          width: 56,
          height: 44,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: missed ? color.redSoft : color.lavSoft,
        }}
      >
        <T size={14} w={600} c={missed ? color.redInk : color.blue}>
          {fmtTime(f.dueAt)}
        </T>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={15} w={500} numberOfLines={1}>
          {f.businessName}
        </T>
        <T size={12} c={color.muted} numberOfLines={1}>
          {missed
            ? 'Missed'
            : f.kind === 'interested'
              ? 'Interested'
              : f.kind === 'meeting'
                ? 'Meeting'
                : f.kind === 'retry'
                  ? 'No answer · retry'
                  : 'Call back'}
          {f.note ? ` · ${f.note}` : ''}
        </T>
      </View>
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: color.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <IconArrow size={16} />
      </View>
    </Pressable>
  );
}

/** NAppToday */
export default function Today() {
  const me = useMe();
  const fu = useFollowUps();
  const next = useNextLead();
  const qc = useQueryClient();
  const [bell, setBell] = useState(false);
  const user = me.data?.user;
  const today = me.data?.today;
  const due = [...(fu.data?.missed ?? []), ...(fu.data?.today ?? [])];
  const nextLead = next.data?.items[0];
  const pct = today ? Math.min(100, Math.round((today.calls / Math.max(1, today.target.minCalls)) * 100)) : 0;
  const ios = user?.platform === 'ios_pwa';

  return (
    <Screen refreshing={me.isRefetching} onRefresh={() => void qc.invalidateQueries()}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={user?.fullName ?? '?'} bg={color.lavSoft} fg={color.blue} />
          <View>
            <T size={13} c={color.muted}>
              {fmtDayLabel(Date.now())}
            </T>
            <T size={18} w={500} accessibilityRole="header">
              {greeting()}, {firstName(user?.fullName)}
            </T>
          </View>
        </View>
        <View>
          <CircleBtn
            label={
              me.data?.unreadNotifications
                ? `Notifications, ${me.data.unreadNotifications} new`
                : 'Notifications'
            }
            onPress={() => setBell(true)}
          >
            <IconBell />
          </CircleBtn>
          {!!me.data?.unreadNotifications && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 10,
                right: 11,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: color.red,
              }}
            />
          )}
        </View>
      </View>

      <PushPrompt />

      {me.data?.pendingCall && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/call/${me.data!.pendingCall!.id}`)}
          style={{ backgroundColor: color.amberSoft, borderRadius: 18, padding: 14 }}
        >
          <T size={14} w={500} c={color.amberInk}>
            Save the outcome of your call to {me.data.pendingCall.businessName} →
          </T>
        </Pressable>
      )}

      <View
        accessibilityLabel="Today's target"
        style={{ borderRadius: 28, padding: 20, gap: 16, overflow: 'hidden' }}
      >
        <Mesh variant="hero" />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T size={14} w={500} c={color.inkSoft}>
            Today’s target
          </T>
          {today && (
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.7)',
              }}
            >
              <T size={12} w={600} c={STATUS_FG[today.status] ?? color.inkSoft}>
                {TARGET_STATUS_LABEL[today.status]}
              </T>
            </View>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <T size={56} w={300} ls={-0.03} lh={1}>
            {today?.calls ?? '–'}
          </T>
          <T size={18} c={color.inkMid}>
            / {today?.target.minCalls ?? 10} calls
          </T>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: pct }}
          style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.65)' }}
        >
          <View style={{ width: `${pct}%`, height: 10, borderRadius: 5, backgroundColor: color.ink }} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[
            { v: String(today?.connected ?? 0), l: 'Connected' },
            { v: fmtTalk(today?.talkSec ?? 0), l: ios ? 'Talk (est.)' : 'Talk time' },
            { v: today?.rank ? `#${today.rank}` : '–', l: 'Team rank' },
          ].map((m) => (
            <View
              key={m.l}
              style={{
                flex: 1,
                backgroundColor: 'rgba(255,255,255,0.7)',
                borderRadius: 16,
                paddingVertical: 10,
                paddingHorizontal: 12,
                gap: 2,
              }}
            >
              <T size={20} w={500}>
                {m.v}
              </T>
              <T size={11} c={color.inkMid}>
                {m.l}
              </T>
            </View>
          ))}
        </View>
      </View>

      {nextLead ? (
        <PrimaryButton
          height={60}
          label={`Call next lead · ${nextLead.businessName.split(/\s+/).slice(0, 2).join(' ').replace(/&$/, '')}`}
          accessibilityLabel={`Call next lead, ${nextLead.businessName}`}
          onPress={() => router.push(`/lead/${nextLead.id}`)}
          right={
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: color.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <IconArrow size={18} />
            </View>
          }
        />
      ) : next.isPending ? null : (
        <Empty title="No open leads" body="Your head will assign new leads soon. Pull down to refresh." />
      )}

      <View
        accessibilityLabel="Follow-ups due"
        style={{ backgroundColor: color.surface, borderRadius: 24, padding: 16, gap: 10 }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T size={17} w={500} accessibilityRole="header">
            Follow-ups due
          </T>
          <Pressable accessibilityRole="link" onPress={() => router.push('/follow-ups')} hitSlop={10}>
            <T size={13} c={color.muted}>
              See all {due.length + (fu.data?.upcoming.length ?? 0)}
            </T>
          </Pressable>
        </View>
        {fu.isPending && <Loading />}
        {fu.data && due.length === 0 && (
          <T size={14} c={color.muted}>
            Nothing due today. Nice!
          </T>
        )}
        {due.slice(0, 3).map((f) => (
          <FuRow key={f.id} f={f} />
        ))}
      </View>
      <NotificationsSheet open={bell} onClose={() => setBell(false)} />
    </Screen>
  );
}
