import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { color, fmtRelativeDay, fmtTime } from '@ck/shared/app';
import { post } from '../api';
import { useNotifications } from '../data';
import { Sheet } from './Sheet';
import { T } from './T';
import { Loading } from './kit';

export function NotificationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useNotifications(open);
  const qc = useQueryClient();
  useEffect(() => {
    if (open && list.data?.items.some((n) => !n.readAt)) {
      void post('/notifications/read', { all: true }).then(() => qc.invalidateQueries({ queryKey: ['me'] }));
    }
  }, [open, list.data, qc]);
  return (
    <Sheet open={open} onClose={onClose} title="Notifications">
      {list.isPending && <Loading />}
      {list.data?.items.length === 0 && (
        <T size={14} c={color.muted}>
          Nothing yet. New leads and reminders show up here.
        </T>
      )}
      {list.data?.items.map((n) => (
        <View
          key={n.id}
          style={{
            backgroundColor: n.readAt ? color.surface : color.lavSoft,
            borderRadius: 18,
            padding: 12,
            gap: 2,
          }}
        >
          <T size={15} w={500}>
            {n.title}
          </T>
          {n.body ? (
            <T size={13} c={color.muted}>
              {n.body}
            </T>
          ) : null}
          <T size={12} c={color.muted}>
            {fmtRelativeDay(n.createdAt)} · {fmtTime(n.createdAt)}
          </T>
        </View>
      ))}
    </Sheet>
  );
}
