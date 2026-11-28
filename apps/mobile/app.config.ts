import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

// EXPO_PUBLIC_API_URL: the website origin that serves /api, e.g. https://codifykit-sales.pages.dev
// EXPO_PUBLIC_EAS_PROJECT_ID: overrides the Expo project used for Android push (default: codifykit-sales)
// google-services.json: the Firebase Android config (project codifykit-sales). Not committed — the
// APK workflow writes it from the GOOGLE_SERVICES_JSON secret. Push needs it; everything else works without.
const EXPO_PROJECT_ID = 'b9ee318d-8951-46b7-af95-0055de16cd22';
const firebaseConfig = existsSync('google-services.json') ? './google-services.json' : undefined;
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Codifykit Sales',
  slug: 'codifykit-sales',
  scheme: 'codifykitsales',
  version: '1.0.2',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  backgroundColor: '#F4F4F2',
  android: {
    package: 'com.codifykit.sales',
    versionCode: 3,
    ...(firebaseConfig ? { googleServicesFile: firebaseConfig } : {}),
    // white mark on the brand blue (scripts/make-icons.cjs); monochrome = Android 13+ themed icons
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundImage: './assets/adaptive-icon-bg.png',
      monochromeImage: './assets/adaptive-icon.png',
      backgroundColor: '#2E3CFF',
    },
    permissions: [
      'android.permission.READ_CALL_LOG',
      'android.permission.READ_PHONE_STATE',
      'android.permission.CALL_PHONE',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.RECEIVE_BOOT_COMPLETED',
    ],
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.ACCESS_FINE_LOCATION'],
    allowBackup: false,
  },
  web: {
    bundler: 'metro',
    output: 'single',
    name: 'Codifykit Sales',
    shortName: 'Sales',
    lang: 'en',
    themeColor: '#F4F4F2',
    backgroundColor: '#F4F4F2',
    favicon: './assets/favicon.png',
  },
  experiments: { baseUrl: '/m', typedRoutes: false },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 150, backgroundColor: '#FFFFFF' },
    ],
    'expo-secure-store',
    'expo-font',
    ['expo-notifications', { color: '#2E3CFF' }],
    'expo-background-task',
    [
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic: false,
          // Code shrinking (R8) removed WorkManager's database constructor, which is only found by
          // name at runtime, and the app closed on launch. Keep it off; the rules below protect
          // that path if shrinking is ever turned back on.
          enableMinifyInReleaseBuilds: false,
          enableShrinkResourcesInReleaseBuilds: false,
          extraProguardRules: [
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
            '-keep class * extends androidx.work.ListenableWorker { <init>(...); }',
          ].join('\n'),
        },
      },
    ],
  ],
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
    // Expo project codifykit-sales (not a secret): Android push goes through Expo's free push service
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || EXPO_PROJECT_ID },
    // public repository whose GitHub Releases hold the APK (the code repository can be private)
    githubRepo: process.env.EXPO_PUBLIC_RELEASES_REPO || 'nihalshx/sales_codifykit_Releases',
  },
});
