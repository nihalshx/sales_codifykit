import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { startCall } from './callflow';
import { errorMessage, HttpError } from './api';
import { useToast } from './ui/Toast';

/** Call button: start on the server, open the dialler, go to "After the call". */
export function useCall() {
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const call = useCallback(
    async (leadId: string, businessName: string) => {
      if (busy) return;
      setBusy(leadId);
      try {
        const a = await startCall(leadId, businessName);
        router.push(`/call/${a.callId}`);
      } catch (e) {
        if (e instanceof HttpError && e.code === 'pending_call') {
          const pending = e.headers?.get('x-pending-call');
          toast(e.message, 'info');
          if (pending) router.push(`/call/${pending}`);
          else void qc.invalidateQueries({ queryKey: ['me'] });
        } else toast(errorMessage(e), 'error');
      } finally {
        setBusy(null);
      }
    },
    [busy, qc, toast],
  );
  return { call, busy };
}
