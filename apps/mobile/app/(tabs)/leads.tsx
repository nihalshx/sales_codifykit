import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { color, fmtShortDate, initials, type LeadListItem } from '@ck/shared/app';
import { useLeadCounts, useMyLeads } from '../../src/data';
import { useCall } from '../../src/useCall';
import { T } from '../../src/ui/T';
import { CircleBtn, Empty, StatusChip } from '../../src/ui/kit';
import { IconArrow, IconBack, IconFilter, IconPhone, IconSearch, IconWhatsApp } from '../../src/ui/icons';
import { fontFamily } from '../../src/ui/theme';

const STAGES: Array<{
  key: string;
  label: string;
  status?: string;
  count: (b: Record<string, number>) => number;
}> = [
  {
    key: 'all',
    label: 'All',
    status: 'new,call_back,no_answer,interested,meeting',
    count: (b) => b.new! + b.call_back! + b.no_answer! + b.interested! + b.meeting!,
  },
  { key: 'new', label: 'New', status: 'new', count: (b) => b.new! },
  { key: 'cb', label: 'Call back', status: 'call_back,no_answer', count: (b) => b.call_back! + b.no_answer! },
  { key: 'int', label: 'Interested', status: 'interested,meeting', count: (b) => b.interested! + b.meeting! },
  { key: 'won', label: 'Won', status: 'won', count: (b) => b.won! },
  {
    key: 'closed',
    label: 'Closed',
    status: 'not_interested,wrong_number',
    count: (b) => b.not_interested! + b.wrong_number!,
  },
];
const TINTS: Array<[string, string]> = [
  [color.lavSoft, color.blueDeep],
  [color.mintSoft, color.mintInk],
  [color.amberSoft, color.amberInk],
];

function LeadCard({
  l,
  i,
  onCall,
  calling,
}: {
  l: LeadListItem;
  i: number;
  onCall: () => void;
  calling: boolean;
}) {
  const [bg, fg] = TINTS[i % 3]!;
  const last =
    l.status === 'meeting' && l.nextFollowUpAt
      ? `Meeting ${fmtShortDate(l.nextFollowUpAt)}`
      : l.lastCalledAt
        ? `Called ${fmtShortDate(l.lastCalledAt)}`
        : l.attempts > 0
          ? `${l.attempts} attempt${l.attempts === 1 ? '' : 's'}`
          : 'Not called yet';
  return (
    <View style={{ backgroundColor: color.surface, borderRadius: 24, padding: 14, gap: 12 }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${l.businessName}`}
        onPress={() => router.push(`/lead/${l.id}`)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <T size={15} w={600} c={fg}>
            {initials(l.businessName)}
          </T>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={16} w={500} numberOfLines={1}>
            {l.businessName}
          </T>
          <T size={12} c={color.muted} numberOfLines={1}>
            {[l.category, l.area].filter(Boolean).join(' · ')}
          </T>
        </View>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: color.line,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <IconArrow size={16} />
        </View>
      </Pressable>
      <View
        style={{
          backgroundColor: color.surface2,
          borderRadius: 16,
          padding: 12,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T size={11} c={color.muted}>
            Top problem
          </T>
          <T size={14} w={500} numberOfLines={1}>
            {l.topProblem ?? 'Already strong online'}
          </T>
        </View>
        <StatusChip status={l.status} />
      </View>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
        accessibilityLabel={`Score ${l.score}`}
      >
        <T size={12} c={color.muted}>
          Score
        </T>
        <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: color.chipNew }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: color.ink, width: `${l.score}%` }} />
        </View>
        <T size={12} w={600}>
          {l.score}
        </T>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T size={12} c={color.muted}>
          {last}
        </T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {l.whatsappUrl && (
            <CircleBtn
              label={`WhatsApp ${l.businessName}`}
              size={44}
              bg={color.mintSoft}
              onPress={() => void Linking.openURL(l.whatsappUrl!)}
            >
              <IconWhatsApp size={17} color={color.mintInk} />
            </CircleBtn>
          )}
          <CircleBtn label={`Call ${l.businessName}`} size={44} bg={color.ink} onPress={onCall}>
            {calling ? (
              <ActivityIndicator color={color.white} />
            ) : (
              <IconPhone size={17} color={color.white} />
            )}
          </CircleBtn>
        </View>
      </View>
    </View>
  );
}

/** NAppLeads */
export default function Leads() {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [stage, setStage] = useState('all');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [sort, setSort] = useState<'score' | 'recent'>('score');
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const st = STAGES.find((s) => s.key === stage)!;
  const list = useMyLeads({ status: st.status, q: dq || undefined, sort });
  const counts = useLeadCounts();
  const { call, busy } = useCall();
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const b = counts.data?.byStatus;

  const header = (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <CircleBtn label="Back" onPress={() => router.navigate('/today')}>
          <IconBack size={18} />
        </CircleBtn>
        <T size={19} w={500} accessibilityRole="header">
          My leads
        </T>
        <CircleBtn
          label={sort === 'score' ? 'Sort by recent' : 'Sort by score'}
          onPress={() => setSort((s) => (s === 'score' ? 'recent' : 'score'))}
        >
          <IconFilter size={18} />
        </CircleBtn>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: 50,
            paddingHorizontal: 18,
            borderRadius: 999,
            backgroundColor: color.surface,
          }}
        >
          <IconSearch size={16} color={color.muted} />
          <TextInput
            accessibilityLabel="Search leads"
            placeholder="Search business or area"
            placeholderTextColor={color.faint}
            value={q}
            onChangeText={setQ}
            style={
              {
                flex: 1,
                height: '100%',
                // 16 px: iPhone Safari zooms the page when an input's text is smaller
                fontSize: 16,
                fontFamily: fontFamily[400],
                color: color.ink,
                outlineStyle: 'none',
              } as never
            }
            returnKeyType="search"
          />
        </View>
        <CircleBtn label="Clear search" size={50} bg={color.ink} onPress={() => setQ('')}>
          <IconFilter size={18} color={color.white} />
        </CircleBtn>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[
          { l: 'Open leads', v: counts.data?.open ?? '–', bg: color.surface, lc: color.muted, vc: color.ink },
          {
            l: 'Hot (score 50+)',
            v: counts.data?.hot ?? '–',
            bg: color.lavSoft,
            lc: color.blue,
            vc: color.blueInk,
          },
          {
            l: 'Win rate',
            v: counts.data ? `${counts.data.winRate}%` : '–',
            bg: color.surface,
            lc: color.muted,
            vc: color.ink,
          },
        ].map((t) => (
          <View key={t.l} style={{ flex: 1, backgroundColor: t.bg, borderRadius: 18, padding: 12, gap: 2 }}>
            <T size={11} c={t.lc}>
              {t.l}
            </T>
            <T size={24} c={t.vc}>
              {String(t.v)}
            </T>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T size={17} w={500}>
          Filter by stage
        </T>
        <T size={12} c={color.muted}>
          Sort: {sort === 'score' ? 'Score' : 'Recent'}
        </T>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -18 }}
        contentContainerStyle={{ paddingHorizontal: 18, gap: 6 }}
        accessibilityRole="tablist"
      >
        {STAGES.map((s) => {
          const on = s.key === stage;
          return (
            <Pressable
              key={s.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setStage(s.key)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                height: 44,
                paddingLeft: 14,
                paddingRight: 6,
                borderRadius: 999,
                backgroundColor: on ? color.ink : color.surface,
              }}
            >
              <T size={14} w={500} c={on ? color.white : color.ink}>
                {s.label}
              </T>
              <View
                style={{
                  minWidth: 26,
                  height: 28,
                  paddingHorizontal: 6,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? color.lavMid : color.chip,
                }}
              >
                <T size={12} w={600} c={on ? color.blueNight : color.inkSoft}>
                  {b ? String(s.count(b)) : '·'}
                </T>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: color.bg }}
      contentContainerStyle={{
        paddingTop: insets.top + 18,
        paddingHorizontal: 18,
        paddingBottom: 110 + insets.bottom,
        gap: 14,
      }}
      data={items}
      keyExtractor={(l) => l.id}
      ListHeaderComponent={header}
      renderItem={({ item, index }) => (
        <LeadCard
          l={item}
          i={index}
          onCall={() => void call(item.id, item.businessName)}
          calling={busy === item.id}
        />
      )}
      ListEmptyComponent={
        list.isPending ? (
          <ActivityIndicator color={color.blue} style={{ marginTop: 20 }} />
        ) : (
          <Empty
            title={dq ? 'No leads match' : 'No leads here'}
            body={dq ? 'Try another search.' : 'Pick another stage, or pull down to refresh.'}
          />
        )
      }
      onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage()}
      onEndReachedThreshold={0.5}
      refreshing={list.isRefetching}
      onRefresh={() => {
        void qc.invalidateQueries({ queryKey: ['leads'] });
        void qc.invalidateQueries({ queryKey: ['leadCounts'] });
      }}
      keyboardShouldPersistTaps="handled"
    />
  );
}
