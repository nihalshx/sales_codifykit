import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { addDays, fmtWeekday, istDateTimeToUtc, istDay, istNow } from '@ck/shared/app';
import { color } from './theme';
import { T } from './T';
import { PrimaryButton } from './kit';
import { Sheet } from './Sheet';

const TIMES = [
  '09:30',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '15:30',
  '16:00',
  '17:00',
  '17:30',
  '18:00',
  '19:00',
  '20:00',
];

function Chip({
  label,
  on,
  onPress,
  disabled,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        height: 42,
        minWidth: 44,
        paddingHorizontal: 16,
        borderRadius: 999,
        justifyContent: 'center',
        backgroundColor: on ? color.ink : color.chip,
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <T size={14} w={500} c={on ? color.white : color.ink}>
        {label}
      </T>
    </Pressable>
  );
}

/** Day + time picker (IST) that works the same on Android and iPhone. */
export function WhenPicker({
  open,
  onClose,
  onPick,
  title = 'Pick a date',
}: {
  open: boolean;
  onClose: () => void;
  onPick: (iso: string) => void;
  title?: string;
}) {
  const today = istDay();
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);
  const [day, setDay] = useState(days[1]!);
  const [time, setTime] = useState('11:00');
  const nowMin = istNow().hour * 60 + istNow().minute;
  const past = (t: string) => day === today && Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) <= nowMin + 10;
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <T size={14} w={500}>
        Day
      </T>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {days.map((d, i) => (
          <Chip
            key={d}
            on={d === day}
            onPress={() => setDay(d)}
            label={
              i === 0
                ? 'Today'
                : i === 1
                  ? 'Tomorrow'
                  : `${fmtWeekday(istDateTimeToUtc(d, '12:00'))} ${Number(d.slice(8))}`
            }
          />
        ))}
      </View>
      <T size={14} w={500}>
        Time
      </T>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TIMES.map((t) => (
          <Chip key={t} label={t} on={t === time && !past(t)} onPress={() => setTime(t)} disabled={past(t)} />
        ))}
      </View>
      <PrimaryButton
        label="Set reminder"
        disabled={past(time)}
        onPress={() => {
          onPick(istDateTimeToUtc(day, time).toISOString());
          onClose();
        }}
      />
    </Sheet>
  );
}
