import Constants from 'expo-constants';
import { Platform } from 'react-native';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  apiUrl?: string;
  githubRepo?: string;
  eas?: { projectId?: string };
};

/** On the web (iPhone app at /m) the API is same-origin. On Android it's the website's origin. */
export const API_BASE = Platform.OS === 'web' ? '' : (extra.apiUrl ?? '').replace(/\/+$/, '');
export const EAS_PROJECT_ID = extra.eas?.projectId ?? null;
export const GITHUB_REPO = extra.githubRepo ?? '';
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
