import type { CallStartResponse } from '@ck/shared/app';
import { post } from './api';
import { store } from './storage';

export interface ActiveCall {
  callId: string;
  leadId: string;
  phone: string;
  businessName: string;
  tappedAt: number;
  returnedAt?: number;
}

/** iPhone: start the call on the server, then hand the number to the Phone app with a tel: link. */
export async function startCall(leadId: string, businessName: string): Promise<ActiveCall> {
  const r = await post<CallStartResponse>('/calls/start', { leadId });
  const active: ActiveCall = {
    callId: r.callId,
    leadId,
    phone: r.phoneE164,
    businessName,
    tappedAt: Date.now(),
  };
  await store.set('activeCall', active);
  window.location.href = `tel:${r.phoneE164}`;
  return active;
}

export const getActiveCall = () => store.get<ActiveCall | null>('activeCall', null);
export const clearActiveCall = () => store.del('activeCall');

/** When the app comes back after the call, remember when — that's the end of the estimate. */
export function watchReturn(onBack?: () => void): () => void {
  const h = async () => {
    if (document.visibilityState !== 'visible') return;
    const a = await getActiveCall();
    if (a && !a.returnedAt && Date.now() - a.tappedAt > 1500) {
      await store.set('activeCall', { ...a, returnedAt: Date.now() });
      onBack?.();
    }
  };
  document.addEventListener('visibilitychange', h);
  return () => document.removeEventListener('visibilitychange', h);
}
