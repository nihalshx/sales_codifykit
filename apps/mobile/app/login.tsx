import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from '@ck/shared/app';
import { useAuth } from '../src/auth';
import { errorMessage } from '../src/api';
import { T } from '../src/ui/T';
import { Mesh } from '../src/ui/Mesh';
import { CrossGrid } from '../src/ui/CrossGrid';
import { Wordmark } from '../src/ui/Logo';
import { ErrorText, Notice, PillInput, PrimaryButton } from '../src/ui/kit';
import { IconLock, IconShield, IconUser } from '../src/ui/icons';
import { TurnstileBox } from '../src/ui/TurnstileBox';
import { InstallHint } from '../src/ui/InstallHint';

/** App login — NAppLogin. */
export default function Login() {
  const { login } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroH, setHeroH] = useState(260);

  async function submit() {
    if (busy) return;
    setError(null);
    if (!username.trim() || !password) return setError('Enter your username and password.');
    setBusy(true);
    try {
      await login(username, password, token);
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
      setReset((r) => r + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1, backgroundColor: color.blueDeep }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <Mesh variant="loginBlue" />
        <View
          onLayout={(e) => setHeroH(e.nativeEvent.layout.height)}
          style={{
            paddingTop: insets.top + 22,
            paddingHorizontal: 24,
            paddingBottom: 30,
            gap: 18,
            overflow: 'hidden',
          }}
        >
          <CrossGrid
            width={Math.min(width, 640)}
            height={heroH}
            cell={15}
            logoScale={0.78}
            logoX={0.98}
            logoY={0.3}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Wordmark width={128} white />
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: 'rgba(14,14,16,0.28)',
              }}
            >
              <T size={12} w={500} c={color.white}>
                Sales app
              </T>
            </View>
          </View>
          <View style={{ gap: 8, paddingTop: 34 }}>
            <T accessibilityRole="header" size={34} w={600} c={color.white} ls={-0.02} lh={1.1}>
              Ready to make{'\n'}today count?
            </T>
            <T size={15} lh={1.45} c={color.white} style={{ opacity: 0.92 }}>
              Sign in with the username and password your head gave you.
            </T>
          </View>
        </View>

        <View
          style={{
            flex: 1,
            backgroundColor: color.bg,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            padding: 22,
            paddingTop: 28,
            paddingBottom: insets.bottom + 30,
            gap: 16,
          }}
        >
          <InstallHint />
          <PillInput
            label="Username"
            icon={<IconUser size={18} color={color.muted} />}
            value={username}
            onChangeText={setUsername}
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
          />
          <PillInput
            label="Password"
            icon={<IconLock size={18} color={color.muted} />}
            secure
            value={password}
            onChangeText={setPassword}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          <TurnstileBox onToken={setToken} resetKey={reset} />
          <ErrorText>{error}</ErrorText>
          <PrimaryButton
            label={busy ? 'Signing in…' : 'Sign in'}
            busy={busy}
            onPress={submit}
            style={{ marginTop: 6 }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: color.divider }} />
            <T size={13} c={color.muted}>
              no sign-up needed
            </T>
            <View style={{ flex: 1, height: 1, backgroundColor: color.divider }} />
          </View>
          <Notice icon={<IconShield size={16} color={color.blue} />}>
            Forgot your password? Ask your head to reset it. Your account works on this phone only.
          </Notice>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
