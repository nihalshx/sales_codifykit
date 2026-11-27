import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import {
  color,
  firstName,
  fmtDuration,
  fmtRelativeDay,
  fmtShortDate,
  fmtTime,
  fmtTime12,
  OUTCOME_LABEL,
  pipelineStage,
  PIPELINE_STEPS,
  STATUS_LABEL,
  STATUS_STYLE,
} from '@ck/shared/app';
import { post, errorMessage } from '../../src/api';
import { useMe } from '../../src/auth';
import { useLead } from '../../src/data';
import { useCall } from '../../src/useCall';
import { Mesh } from '../../src/ui/Mesh';
import { T } from '../../src/ui/T';
import { Btn, CircleBtn, ErrorText, Loading, PrimaryButton } from '../../src/ui/kit';
import { IconBack, IconCalendar, IconPhone } from '../../src/ui/icons';
import { WhenPicker } from '../../src/ui/WhenPicker';
import { useToast } from '../../src/ui/Toast';

const safeUrl = (u: string) => (/^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`);
const instaUrl = (v: string) =>
  /^https?:\/\//i.test(v.trim()) ? v.trim() : `https://instagram.com/${v.trim().replace(/^@/, '')}`;

/** Bold the executive's own name inside the opening line. */
function Script({ text, name }: { text: string; name: string }) {
  const parts = name ? text.split(new RegExp(`(\\b${name}\\b)`)) : [text];
  return (
    <T size={15} w={300} lh={1.5} c={color.white}>
      “
      {parts.map((p, i) =>
        p === name ? (
          <T key={i} size={15} w={600} c={color.white}>
            {p}
          </T>
        ) : (
          p
        ),
      )}
      ”
    </T>
  );
}

/** NAppLead */
export default function LeadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const lead = useLead(id);
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const { call, busy } = useCall();
  const [picker, setPicker] = useState(false);
  const l = lead.data;

  if (!l)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: color.bg,
          paddingTop: insets.top + 18,
          paddingHorizontal: 18,
          gap: 14,
        }}
      >
        <CircleBtn
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/leads'))}
        >
          <IconBack size={18} />
        </CircleBtn>
        {lead.isPending ? <Loading /> : <ErrorText>{errorMessage(lead.error)}</ErrorText>}
      </View>
    );

  const stage = pipelineStage(l.status, l.attempts);
  const lastCall = l.calls[0];
  const st = STATUS_STYLE[l.status];
  const statusLabel =
    l.openFollowUp && ['call_back', 'interested', 'no_answer'].includes(l.status)
      ? `${STATUS_LABEL[l.status]} · ${fmtRelativeDay(l.openFollowUp.dueAt)} ${fmtTime12(l.openFollowUp.dueAt)}`
      : STATUS_LABEL[l.status];
  const execName = firstName(me.data?.user.fullName);
  const acts = [
    { l: 'Call', g: 'CALL', on: true, press: () => void call(l.id, l.businessName) },
    {
      l: 'WhatsApp',
      g: 'WA',
      on: !!l.whatsappUrl,
      press: () => l.whatsappUrl && void Linking.openURL(l.whatsappUrl),
    },
    {
      l: 'Instagram',
      g: 'IG',
      on: !!l.instagram,
      press: () => l.instagram && void Linking.openURL(instaUrl(l.instagram)),
    },
    {
      l: 'Website',
      g: 'WEB',
      on: !!l.website,
      press: () => l.website && void Linking.openURL(safeUrl(l.website)),
    },
  ];

  const steps = PIPELINE_STEPS.map((t, i) => {
    const done = i < stage || (i === 0 && stage >= 0);
    const now = i === stage && i > 0;
    let d = 'Pending';
    if (i === 0) d = `${fmtShortDate(l.createdAt)}${l.importFileName ? ` · from ${l.importFileName}` : ''}`;
    else if (i === 1 && lastCall)
      d = `${fmtShortDate(lastCall.startedAt)} · ${fmtDuration(lastCall.durationSec)} call`;
    else if (i <= stage) d = lastCall ? fmtShortDate(lastCall.startedAt) : 'Done';
    const tag = i === 0 ? 'CSV' : now ? STATUS_LABEL[l.status] : '';
    return { t, d, tag, done: done && !now, now, last: i === PIPELINE_STEPS.length - 1 };
  });

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 + insets.bottom, gap: 14 }}>
        <View
          style={{
            paddingTop: insets.top + 18,
            paddingHorizontal: 18,
            paddingBottom: 22,
            borderBottomLeftRadius: 32,
            borderBottomRightRadius: 32,
            overflow: 'hidden',
            gap: 18,
          }}
        >
          <Mesh variant="lead" />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <CircleBtn
              label="Back"
              bg="rgba(255,255,255,0.7)"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/leads'))}
            >
              <IconBack size={18} />
            </CircleBtn>
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: color[st.bg],
                maxWidth: '70%',
              }}
            >
              <T size={12} w={600} c={color[st.fg]} numberOfLines={1}>
                {statusLabel}
              </T>
            </View>
          </View>
          <View style={{ gap: 4 }}>
            <T size={13} c={color.inkSoft}>
              {[l.category, l.area, l.attempts ? `Attempt ${l.attempts + 1}` : 'First call']
                .filter(Boolean)
                .join(' · ')}
            </T>
            <T size={30} w={500} ls={-0.02} accessibilityRole="header">
              {l.businessName}
            </T>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View
              style={{
                flex: 1,
                backgroundColor: 'rgba(255,255,255,0.75)',
                borderRadius: 18,
                paddingVertical: 10,
                paddingHorizontal: 12,
              }}
            >
              <T size={11} c={color.inkMid}>
                Lead score
              </T>
              <T size={26}>
                {l.score}
                <T size={13} c={color.inkMid}>
                  {' '}
                  /100
                </T>
              </T>
            </View>
            <View
              style={{
                flex: 1,
                backgroundColor: 'rgba(255,255,255,0.75)',
                borderRadius: 18,
                paddingVertical: 10,
                paddingHorizontal: 12,
              }}
            >
              <T size={11} c={color.inkMid}>
                Problems found
              </T>
              <T size={26}>{l.problems.length}</T>
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: 18, flexDirection: 'row', gap: 8 }}>
          {acts.map((a, i) => (
            <Pressable
              key={a.l}
              accessibilityRole="button"
              accessibilityLabel={a.on ? a.l : `${a.l} not available`}
              accessibilityState={{ disabled: !a.on }}
              disabled={!a.on}
              onPress={a.press}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 6,
                paddingVertical: 12,
                paddingHorizontal: 4,
                borderRadius: 20,
                backgroundColor: i === 0 ? color.lavSoft : color.surface,
                opacity: a.on ? 1 : 0.45,
              }}
            >
              <T size={13} w={700} c={i === 0 ? color.blueDeep : color.ink}>
                {a.g}
              </T>
              <T size={12} w={500} c={i === 0 ? color.blueDeep : color.ink}>
                {a.l}
              </T>
            </Pressable>
          ))}
        </View>

        <View
          accessibilityLabel="Call script"
          style={{
            marginHorizontal: 18,
            backgroundColor: color.ink,
            borderRadius: 24,
            paddingVertical: 16,
            paddingHorizontal: 18,
            gap: 8,
          }}
        >
          <T size={12} w={500} c={color.lavMid}>
            Opening line
          </T>
          {l.openingLine ? (
            <Script text={l.openingLine} name={execName} />
          ) : (
            <T size={15} w={300} c={color.white}>
              No script for this lead — introduce yourself and Codifykit, then ask about their website.
            </T>
          )}
        </View>

        <View
          accessibilityLabel="Pipeline"
          style={{
            marginHorizontal: 18,
            backgroundColor: color.surface,
            borderRadius: 24,
            paddingVertical: 16,
            paddingHorizontal: 18,
            gap: 4,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              marginBottom: 8,
            }}
          >
            <T size={17} w={500}>
              Pipeline
            </T>
            <T size={12} c={color.muted}>
              Stage {stage + 1} of 5
            </T>
          </View>
          {steps.map((s) => (
            <View key={s.t} style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ alignItems: 'center' }}>
                <View
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    borderWidth: 2,
                    borderColor: s.done || s.now ? color.ink : color.ringIdle,
                    backgroundColor: s.done ? color.ink : color.surface,
                  }}
                />
                <View
                  style={{
                    width: 2,
                    flex: 1,
                    minHeight: 22,
                    backgroundColor: s.last ? 'transparent' : s.done ? color.ink : color.divider,
                  }}
                />
              </View>
              <View
                style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 10 }}
              >
                <View style={{ flex: 1, gap: 1 }}>
                  <T size={14} w={500} c={s.done || s.now ? color.ink : color.faint}>
                    {s.t}
                  </T>
                  <T size={12} c={color.muted}>
                    {s.d}
                  </T>
                </View>
                <T size={12} w={500} c={s.now ? color.amberInk : s.done ? color.muted : color.faint}>
                  {s.tag}
                </T>
              </View>
            </View>
          ))}
        </View>

        {(l.problems.length > 0 || l.services.length > 0) && (
          <View
            accessibilityLabel="Problems and pitch"
            style={{
              marginHorizontal: 18,
              backgroundColor: color.surface,
              borderRadius: 24,
              paddingVertical: 16,
              paddingHorizontal: 18,
              gap: 10,
            }}
          >
            <T size={17} w={500}>
              Problems to mention
            </T>
            {l.problems.map((p) => (
              <View key={p} style={{ flexDirection: 'row', gap: 10 }}>
                <View
                  style={{ width: 6, height: 6, marginTop: 7, borderRadius: 3, backgroundColor: color.red }}
                />
                <T size={14} lh={1.4} style={{ flex: 1 }}>
                  {p}
                </T>
              </View>
            ))}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 }}>
              {l.services.map((t) => (
                <View
                  key={t}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: color.lavSoft,
                  }}
                >
                  <T size={12} w={500} c={color.blueDeep}>
                    {t}
                  </T>
                </View>
              ))}
            </View>
          </View>
        )}

        {(l.notes || l.calls.length > 0) && (
          <View
            style={{
              marginHorizontal: 18,
              backgroundColor: color.surface,
              borderRadius: 24,
              paddingVertical: 16,
              paddingHorizontal: 18,
              gap: 10,
            }}
          >
            <T size={17} w={500}>
              History
            </T>
            {l.notes ? (
              <T size={14} lh={1.45} c={color.inkSoft}>
                Note: {l.notes}
              </T>
            ) : null}
            {l.calls.slice(0, 5).map((cl) => (
              <View key={cl.id} style={{ gap: 2 }}>
                <T size={13} w={500}>
                  {fmtShortDate(cl.startedAt)} {fmtTime(cl.startedAt)} · {fmtDuration(cl.durationSec)}{' '}
                  {cl.source === 'android_calllog' ? 'verified' : 'estimated'}
                  {cl.outcome ? ` · ${OUTCOME_LABEL[cl.outcome]}` : ''}
                </T>
                {cl.notes ? (
                  <T size={13} c={color.muted}>
                    {cl.notes}
                  </T>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingTop: 14,
          paddingHorizontal: 18,
          paddingBottom: 22 + insets.bottom,
          flexDirection: 'row',
          gap: 10,
          backgroundColor: 'rgba(244,244,242,0.96)',
        }}
      >
        <PrimaryButton
          style={{ flex: 1.4 }}
          label="Call now"
          busy={busy === l.id}
          icon={<IconPhone size={18} color={color.white} />}
          onPress={() => void call(l.id, l.businessName)}
        />
        <Btn
          style={{ flex: 1 }}
          height={56}
          label="Follow-up"
          icon={<IconCalendar size={18} />}
          onPress={() => setPicker(true)}
        />
      </View>
      <WhenPicker
        open={picker}
        onClose={() => setPicker(false)}
        title="Remind me to call"
        onPick={async (iso) => {
          try {
            await post('/follow-ups', {
              leadId: l.id,
              dueAt: iso,
              kind: l.status === 'interested' ? 'interested' : 'call_back',
            });
            toast(`Reminder set for ${fmtRelativeDay(iso)} ${fmtTime(iso)}`, 'ok');
            void qc.invalidateQueries({ queryKey: ['lead', l.id] });
            void qc.invalidateQueries({ queryKey: ['followups'] });
          } catch (e) {
            toast(errorMessage(e), 'error');
          }
        }}
      />
    </View>
  );
}
