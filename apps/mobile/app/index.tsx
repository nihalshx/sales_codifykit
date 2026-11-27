import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { color } from '@ck/shared/app';
import { useAuth, useMe } from '../src/auth';
import { Loading } from '../src/ui/kit';

/** Decides where to go: sign in → new password → tracking notice → unfinished call → Today. */
export default function Index() {
  const { ready, signedIn } = useAuth();
  const me = useMe();
  if (!ready) return null;
  if (!signedIn) return <Redirect href="/login" />;
  if (me.isPending)
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: color.bg }}>
        <Loading />
      </View>
    );
  if (me.error || !me.data) return <Redirect href="/login" />;
  const u = me.data.user;
  if (u.mustChangePassword) return <Redirect href="/change-password" />;
  if (u.needsConsent) return <Redirect href="/consent" />;
  if (me.data.pendingCall) return <Redirect href={`/call/${me.data.pendingCall.id}`} />;
  return <Redirect href="/today" />;
}
