import { Linking } from 'react-native';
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

/** Android: start the call on the server, then open the dialler. The duration comes from the call log. */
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
  await Linking.openURL(`tel:${r.phoneE164}`);
  return active;
}

export const getActiveCall = () => store.get<ActiveCall | null>('activeCall', null);
export const clearActiveCall = () => store.del('activeCall');
export function watchReturn(_onBack?: () => void): () => void {
  return () => {};
}
