import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Outfit_200ExtraLight,
  Outfit_300Light,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
} from '@expo-google-fonts/outfit';
import { color } from '@ck/shared/app';
import { AuthProvider, queryClient, useAuth } from '../src/auth';
import { flushQueue } from '../src/api';
import { registerBackgroundSync } from '../src/background';
import { listenForTaps, setupNotifications } from '../src/notifications';
import { syncCallLog } from '../src/calllog';
import { Splash } from '../src/ui/Splash';
import { ToastProvider } from '../src/ui/Toast';
import { reportFirstStart } from '../src/report';

void SplashScreen.preventAutoHideAsync().catch(() => {});

/** Runs while signed in: push, reminders, background sync, offline queue. */
function SignedInEffects() {
  const { signedIn } = useAuth();
  useEffect(() => {
    if (!signedIn) return;
    void setupNotifications().catch(() => {});
    void registerBackgroundSync().catch(() => {});
    const stopTaps = listenForTaps();
    const onActive = () => {
      void flushQueue().then((n) => {
        if (n) void queryClient.invalidateQueries();
      });
      void syncCallLog().catch(() => {});
    };
    onActive();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && onActive());
    return () => {
      stopTaps();
      sub.remove();
    };
  }, [signedIn]);
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Outfit_200ExtraLight,
    Outfit_300Light,
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
  });
  const [intro, setIntro] = useState(true);
  const ready = fontsLoaded || !!fontError;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  const done = useCallback(() => {
    setIntro(false);
    void reportFirstStart();
  }, []);
  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <View style={{ flex: 1, backgroundColor: color.bg }}>
              <StatusBar style="dark" />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: color.bg },
                  animation: Platform.OS === 'web' ? 'none' : 'slide_from_right',
                }}
              />
              <SignedInEffects />
              {intro && <Splash onDone={done} />}
            </View>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
