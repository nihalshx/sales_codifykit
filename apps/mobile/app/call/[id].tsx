import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import {
  addDays,
  color,
  estimatePwaDuration,
  fmtDuration,
  fmtRelativeDay,
  fmtTime,
  istDateTimeToUtc,
  istDay,
  istNow,
  NOT_INTERESTED_REASONS,
  REASON_LABEL,
  RULES,
  validateOutcome,
  type CallCompleteResponse,
  type NotInterestedReason,
  type Outcome,
} from '@ck/shared/app';
import { enqueue, errorMessage, HttpError, post } from '../../src/api';
import { useMe } from '../../src/auth';
import { clearActiveCall, getActiveCall, watchReturn, type ActiveCall } from '../../src/callflow';
import { findCall, hasCallLogPermission, requestCallPermissions } from '../../src/calllog';
import { Mesh } from '../../src/ui/Mesh';
import { T } from '../../src/ui/T';
import { Btn, ErrorText, PrimaryButton } from '../../src/ui/kit';
import { WhenPicker } from '../../src/ui/WhenPicker';
import { fontFamily } from '../../src/ui/theme';
import { useToast } from '../../src/ui/Toast';
import { success, warn } from '../../src/ui/haptics';

type Choice = 'interested' | 'call_back' | 'not_interested' | 'not_picked' | 'wrong_number' | 'deal';
const OPTIONS: Array<[Choice, string, string]> = [
  ['interested', 'Interested', color.blue],
  ['call_back', 'Call back', color.amber],
  ['not_interested', 'Not interested', color.red],
  ['not_picked', 'Not picked', color.dotIdle],
  ['wrong_number', 'Wrong number', color.dotIdle],
  ['deal', 'Meeting / won', color.green],
];

function slots(): Array<{ label: string; iso: string }> {
  const now = Date.now();
  const today = istDay(now);
  const out: Array<{ label: string; iso: string }> = [];
  const p = istNow(now);
  // an hour from now, on the half hour, inside sensible calling hours (10:00–20:00)
  const half = Math.max(10 * 60, Math.ceil((p.hour * 60 + p.minute + 60) / 30) * 30);
  if (half <= 20 * 60) {
    const hh = String(Math.floor(half / 60)).padStart(2, '0');
    const mm = String(half % 60).padStart(2, '0');
    out.push({ label: `Today ${hh}:${mm}`, iso: istDateTimeToUtc(today, `${hh}:${mm}`).toISOString() });
  }
  out.push({ label: 'Tomorrow 11:00', iso: istDateTimeToUtc(addDays(today, 1), '11:00').toISOString() });
  // next Monday (or the day after tomorrow if that's sooner than a week away)
  const wd = p.weekday;
  const toMon = (8 - wd) % 7 || 7;
  const monDay = addDays(today, toMon === 1 ? 8 : toMon);
  out.push({
    label: `${toMon === 1 ? 'Next Mon' : 'Mon'} 10:00`,
    iso: istDateTimeToUtc(monDay, '10:00').toISOString(),
  });
  return out;
}

/** NAppOutcome — "After the call". Every call needs an outcome before the next one. */
export default function CallOutcome() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [deviceCallId, setDeviceCallId] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [deal, setDeal] = useState<'meeting' | 'won'>('meeting');
  const [slot, setSlot] = useState<string | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [reason, setReason] = useState<NotInterestedReason | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isWeb = Platform.OS === 'web';
  const source = isWeb ? 'pwa_estimate' : 'android_calllog';
  const opts = useMemo(slots, []);
  const businessName = active?.businessName ?? me.data?.pendingCall?.businessName ?? 'your lead';

  const measure = useCallback(async () => {
    const a = await getActiveCall();
    const current = a && a.callId === id ? a : null;
    setActive(current);
    if (!current) {
      const p = me.data?.pendingCall;
      if (p?.id === id && isWeb) setDuration(0);
      else if (p?.id === id) {
        const found = await findCall(p.phoneE164, Date.parse(p.startedAt));
        setDuration(found?.duration ?? 0);
        setDeviceCallId(found?.id ?? null);
      } else setDuration((d) => d ?? 0);
      return;
    }
    if (isWeb) {
      setDuration(current.returnedAt ? estimatePwaDuration(current.tappedAt, current.returnedAt) : 0);
      return;
    }
    if (!hasCallLogPermission()) await requestCallPermissions();
    const found = await findCall(current.phone, current.tappedAt);
    setDuration(found?.duration ?? 0);
    setDeviceCallId(found?.id ?? null);
  }, [id, isWeb, me.data?.pendingCall]);

  useEffect(() => {
    void measure();
    const stopWeb = watchReturn(() => void measure());
    const sub = AppState.addEventListener(
      'change',
      (s) => s === 'active' && setTimeout(() => void measure(), 600),
    );
    return () => {
      stopWeb();
      sub.remove();
    };
  }, [measure]);

  const outcome: Outcome | null = choice === 'deal' ? deal : choice;
  const needsDate = outcome === 'interested' || outcome === 'call_back' || outcome === 'meeting';
  const followUpAt = needsDate ? (custom ?? slot) : null;
  const zero = (duration ?? 0) <= 0;

  async function save() {
    if (!outcome || duration == null) return;
    setError(null);
    const input = {
      durationSec: duration,
      outcome,
      reason: outcome === 'not_interested' ? reason : null,
      notes: notes.trim() || null,
      followUpAt,
    };
    const check = validateOutcome(input);
    if (!check.ok) {
      warn();
      return setError(check.message);
    }
    setBusy(true);
    const body = { ...input, source, deviceCallId };
    try {
      const r = await post<CallCompleteResponse>(`/calls/${id}/complete`, body);
      await clearActiveCall();
      success();
      if (r.flagged) toast('Saved. Lots of very short calls today — your head may check these.', 'info');
      else toast('Saved', 'ok');
      await qc.invalidateQueries();
      router.replace(r.nextLeadId ? `/lead/${r.nextLeadId}` : '/today');
    } catch (e) {
      if (e instanceof HttpError && e.code === 'offline') {
        await enqueue('POST', `/calls/${id}/complete`, body);
        await clearActiveCall();
        toast('No connection — saved on this phone and will send automatically.', 'info');
        router.replace('/today');
      } else if (e instanceof HttpError && e.code === 'already_saved') {
        await clearActiveCall();
        router.replace('/today');
      } else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const chip = (on: boolean) => ({ bg: on ? color.ink : color.chip, fg: on ? color.white : color.ink });

  return (
    <View style={{ flex: 1, backgroundColor: color.bg }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingHorizontal: 18,
          paddingBottom: 140 + insets.bottom,
          gap: 16,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          accessibilityLabel="Call summary"
          style={{
            borderRadius: 28,
            paddingVertical: 18,
            paddingHorizontal: 20,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            overflow: 'hidden',
          }}
        >
          <Mesh variant="outcome" />
          <View style={{ gap: 2, flex: 1 }}>
            <T size={13} c={color.inkSoft} numberOfLines={1}>
              Call ended · {businessName}
            </T>
            <T size={44} w={300} ls={-0.03} lh={1.05} accessibilityLiveRegion="polite">
              {duration == null ? '…' : fmtDuration(duration)}
            </T>
          </View>
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.8)',
            }}
          >
            <T
              size={12}
              w={600}
              c={
                duration == null ? color.muted : zero ? color.redInk : isWeb ? color.amberInk : color.mintInk
              }
            >
              {duration == null ? 'Measuring' : zero ? 'Not connected' : isWeb ? 'Estimated' : 'Verified'}
            </T>
          </View>
        </View>
        {!isWeb && zero && duration != null && (
          <Pressable accessibilityRole="button" onPress={() => void measure()} hitSlop={8}>
            <T size={13} c={color.blue}>
              Still on the call or just finished? Tap to check the call log again.
            </T>
          </Pressable>
        )}

        <T size={24} w={500} ls={-0.01} accessibilityRole="header">
          How did it go?
        </T>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Outcome"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        >
          {OPTIONS.map(([k, label, dot]) => {
            const on = choice === k;
            const blocked = zero && (k === 'interested' || k === 'deal');
            return (
              <Pressable
                key={k}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: blocked }}
                accessibilityHint={blocked ? 'Needs a connected call' : undefined}
                onPress={() => {
                  if (blocked) {
                    setError(
                      'This call lasted 0 seconds, so it can’t be Interested, Meeting or Won. Choose Not picked or Call back.',
                    );
                    return;
                  }
                  setError(null);
                  setChoice(k);
                }}
                style={{
                  width: '48.6%',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: 58,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderRadius: 20,
                  backgroundColor: on ? color.ink : color.surface,
                  opacity: blocked ? 0.45 : 1,
                }}
              >
                <View
                  style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? color.white : dot }}
                />
                <T size={15} w={500} c={on ? color.white : color.ink}>
                  {label}
                </T>
              </Pressable>
            );
          })}
        </View>

        {choice === 'deal' && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['meeting', 'won'] as const).map((d) => (
              <Btn
                key={d}
                label={d === 'meeting' ? 'Meeting set' : 'Won 🎉'}
                height={46}
                onPress={() => setDeal(d)}
                bg={chip(deal === d).bg}
                fg={chip(deal === d).fg}
                style={{ flex: 1 }}
              />
            ))}
          </View>
        )}

        {needsDate && (
          <View style={{ backgroundColor: color.surface, borderRadius: 24, padding: 16, gap: 10 }}>
            <T size={14} w={500}>
              {outcome === 'meeting' ? 'Meeting date' : 'Follow-up reminder'}{' '}
              <T size={14} w={500} c={color.redInk}>
                · required
              </T>
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
              {opts.map((s) => {
                const on = !custom && slot === s.iso;
                return (
                  <Btn
                    key={s.label}
                    label={s.label}
                    height={42}
                    bg={chip(on).bg}
                    fg={chip(on).fg}
                    onPress={() => {
                      setCustom(null);
                      setSlot(s.iso);
                    }}
                    accessibilityState={{ checked: on }}
                  />
                );
              })}
              <Btn
                label={custom ? `${fmtRelativeDay(custom)} ${fmtTime(custom)}` : 'Pick date'}
                height={42}
                bg={chip(!!custom).bg}
                fg={chip(!!custom).fg}
                onPress={() => setPicker(true)}
              />
            </View>
            {!isWeb ? null : (
              <T size={12} c={color.muted}>
                On iPhone, reminders can arrive up to 15 minutes late.
              </T>
            )}
          </View>
        )}

        {outcome === 'not_interested' && (
          <View style={{ backgroundColor: color.surface, borderRadius: 24, padding: 16, gap: 10 }}>
            <T size={14} w={500}>
              Reason{' '}
              <T size={14} w={500} c={color.redInk}>
                · required
              </T>
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
              {NOT_INTERESTED_REASONS.map((r) => (
                <Btn
                  key={r}
                  label={REASON_LABEL[r]}
                  height={42}
                  bg={chip(reason === r).bg}
                  fg={chip(reason === r).fg}
                  onPress={() => setReason(r)}
                  accessibilityState={{ checked: reason === r }}
                />
              ))}
            </View>
          </View>
        )}

        <View style={{ gap: 8 }}>
          <T size={14} w={500} nativeID="notes-label">
            Notes
            {outcome && ['interested', 'meeting', 'won'].includes(outcome)
              ? ` · at least ${RULES.minPositiveNotes} characters`
              : ''}
          </T>
          <TextInput
            accessibilityLabel="Notes"
            accessibilityLabelledBy="notes-label"
            multiline
            numberOfLines={3}
            maxLength={2000}
            value={notes}
            onChangeText={setNotes}
            placeholder="What did they say? What should happen next?"
            placeholderTextColor={color.faint}
            style={
              {
                minHeight: 96,
                borderRadius: 22,
                paddingVertical: 14,
                paddingHorizontal: 16,
                // 16 px: iPhone Safari zooms the page when an input's text is smaller
                fontSize: 16,
                fontFamily: fontFamily[400],
                color: color.ink,
                backgroundColor: color.surface,
                textAlignVertical: 'top',
                outlineStyle: 'none',
              } as never
            }
          />
        </View>
        <ErrorText>{error}</ErrorText>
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
          gap: 8,
          backgroundColor: 'rgba(244,244,242,0.96)',
        }}
      >
        <PrimaryButton
          label="Save & next lead"
          height={58}
          busy={busy}
          disabled={!outcome || duration == null}
          onPress={save}
        />
        <T size={12} c={color.muted} center>
          Every call needs an outcome before the next one.
        </T>
      </View>
      <WhenPicker
        open={picker}
        onClose={() => setPicker(false)}
        onPick={(iso) => setCustom(iso)}
        title={outcome === 'meeting' ? 'Meeting date' : 'Follow-up'}
      />
    </View>
  );
}
