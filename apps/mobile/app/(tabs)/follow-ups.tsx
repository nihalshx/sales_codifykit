import { ActivityIndicator, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  color,
  fmtRelativeDay,
  fmtShortDate,
  fmtTime,
  fmtWeekday,
  istDateTimeToUtc,
  istDay,
  FOLLOW_UP_LABEL,
  type FollowUpItem,
} from '@ck/shared/app';
import { useFollowUps } from '../../src/data';
import { useCall } from '../../src/useCall';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/T';
import { CircleBtn, Empty, Loading } from '../../src/ui/kit';
import { IconPhone } from '../../src/ui/icons';

function Row({
  f,
  tone,
  onCall,
  calling,
}: {
  f: FollowUpItem;
  tone: 'missed' | 'today' | 'upcoming';
  onCall: () => void;
  calling: boolean;
}) {
  const [bg, fg] =
    tone === 'missed'
      ? [color.redSoft, color.redInk]
      : tone === 'today'
        ? [color.lavSoft, color.blueDeep]
        : [color.mintSoft, color.mintInk];
  const day =
    tone === 'today' ? 'Today' : tone === 'missed' ? fmtShortDate(f.dueAt) : fmtRelativeDay(f.dueAt);
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        backgroundColor: color.surface,
        borderRadius: 22,
        padding: 12,
      }}
    >
      <View
        style={{
          width: 58,
          height: 52,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: bg,
        }}
      >
        <T size={15} w={600} c={fg}>
          {fmtTime(f.dueAt)}
        </T>
        <T size={10} c={fg}>
          {day}
        </T>
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push(`/lead/${f.leadId}`)}
        style={{ flex: 1, minWidth: 0, gap: 2 }}
      >
        <T size={15} w={500} numberOfLines={1}>
          {f.businessName}
        </T>
        <T size={12} c={color.muted} numberOfLines={1}>
          {FOLLOW_UP_LABEL[f.kind]}
          {f.kind === 'retry' ? ` · attempt ${f.attempts + 1}` : ''}
          {f.note ? ` · ${f.note}` : ''}
        </T>
      </Pressable>
      <CircleBtn label={`Call ${f.businessName}`} bg={color.ink} onPress={onCall}>
        {calling ? <ActivityIndicator color={color.white} /> : <IconPhone size={17} color={color.white} />}
      </CircleBtn>
    </View>
  );
}

/** NAppFollowups */
export default function FollowUps() {
  const fu = useFollowUps();
  const qc = useQueryClient();
  const { call, busy } = useCall();
  const d = fu.data;
  const today = istDay();
  const week = (d?.week ?? []).slice(0, 6);
  const total = (d?.missed.length ?? 0) + (d?.today.length ?? 0) + (d?.upcoming.length ?? 0);
  const groups: Array<{
    title: string;
    c: string;
    tone: 'missed' | 'today' | 'upcoming';
    items: FollowUpItem[];
  }> = [
    { title: `Missed · ${d?.missed.length ?? 0}`, c: color.redInk, tone: 'missed', items: d?.missed ?? [] },
    { title: `Today · ${d?.today.length ?? 0}`, c: color.ink, tone: 'today', items: d?.today ?? [] },
    { title: 'Upcoming', c: color.muted, tone: 'upcoming', items: d?.upcoming ?? [] },
  ];
  return (
    <Screen
      gap={16}
      refreshing={fu.isRefetching}
      onRefresh={() => void qc.invalidateQueries({ queryKey: ['followups'] })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T size={28} w={500} ls={-0.02} accessibilityRole="header">
          Follow-ups
        </T>
        <T size={13} c={color.muted}>
          {total} this week
        </T>
      </View>
      <View accessibilityLabel="This week" style={{ flexDirection: 'row', gap: 6 }}>
        {week.map((w) => {
          const isToday = w.day === today;
          const dt = istDateTimeToUtc(w.day, '12:00');
          return (
            <View
              key={w.day}
              accessibilityLabel={`${fmtWeekday(dt)} ${Number(w.day.slice(8))}: ${w.count} follow-ups${w.missed ? `, ${w.missed} missed` : ''}`}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 4,
                paddingVertical: 10,
                borderRadius: 18,
                backgroundColor: isToday ? color.ink : color.surface,
              }}
            >
              <T size={11} c={isToday ? color.white : color.ink} style={{ opacity: 0.8 }}>
                {fmtWeekday(dt)}
              </T>
              <T size={18} w={500} c={isToday ? color.white : color.ink}>
                {Number(w.day.slice(8))}
              </T>
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: w.missed
                    ? color.red
                    : isToday
                      ? color.lavMid
                      : w.count
                        ? color.dotIdle
                        : 'transparent',
                }}
              />
            </View>
          );
        })}
      </View>
      {fu.isPending && <Loading />}
      {d && total === 0 && (
        <Empty title="No follow-ups" body="When a lead asks you to call back, the reminder shows up here." />
      )}
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <View key={g.tone} style={{ gap: 8 }}>
            <T size={15} w={500} c={g.c} accessibilityRole="header">
              {g.title}
            </T>
            {g.items.map((f) => (
              <Row
                key={f.id}
                f={f}
                tone={g.tone}
                onCall={() => void call(f.leadId, f.businessName)}
                calling={busy === f.leadId}
              />
            ))}
          </View>
        ))}
    </Screen>
  );
}
