import 'react-native-url-polyfill/auto';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type User } from '@supabase/supabase-js';
import * as AuthSession from 'expo-auth-session';
import {
  createStorageAdapter,
  CIPHER_KEY_STORAGE_NAME,
  isPkceKey,
  isRefreshTokenKey,
  StorageEngine,
  SecureStorageEngine,
} from '../utils/storageAdapter';

export {
  createStorageAdapter,
  CIPHER_KEY_STORAGE_NAME,
  isPkceKey,
  isRefreshTokenKey,
  StorageEngine,
  SecureStorageEngine,
};

// Polyfill global crypto.getRandomValues for Hermes & Supabase PKCE state generation
if (typeof globalThis.crypto !== 'object') {
  (globalThis as any).crypto = {};
}
if (typeof (globalThis.crypto as any).getRandomValues !== 'function') {
  (globalThis.crypto as any).getRandomValues = (array: any) => Crypto.getRandomValues(array);
}

const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '';
const rawSupabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';

const PLACEHOLDER_URLS = new Set(['https://your-project.supabase.co', 'https://placeholder.supabase.co']);
const PLACEHOLDER_KEYS = new Set(['your-supabase-anon-key', 'placeholder-anon-key']);

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    rawSupabaseUrl &&
      rawSupabaseAnonKey &&
      !PLACEHOLDER_URLS.has(rawSupabaseUrl) &&
      !PLACEHOLDER_KEYS.has(rawSupabaseAnonKey) &&
      rawSupabaseUrl.startsWith('https://')
  );
};

const supabaseUrl = rawSupabaseUrl || 'https://placeholder.supabase.co';
const supabaseAnonKey = rawSupabaseAnonKey || 'placeholder-anon-key';

/**
 * Custom storage adapter for Supabase implementing the Encrypted-Blob Pattern:
 * - PKCE code-verifier and refresh tokens are stored in SecureStore (< 200 bytes).
 * - Full session payloads are encrypted using a 256-bit key from SecureStore and saved in AsyncStorage.
 * - Resolves Android 2048-byte SecureStore truncation.
 */
export const ExpoSecureStoreAdapter = createStorageAdapter({
  secureStore: SecureStore,
  asyncStorage: AsyncStorage,
});

const GCAL_PROVIDER_TOKEN_KEY = 'cadence_gcal_provider_token';
const GCAL_PROVIDER_REFRESH_KEY = 'cadence_gcal_provider_refresh_token';
const GCAL_PROVIDER_EXPIRY_KEY = 'cadence_gcal_provider_expires_at';

export async function saveGoogleProviderTokens(params: {
  providerToken?: string | null;
  providerRefreshToken?: string | null;
  expiresInSeconds?: number;
}): Promise<void> {
  try {
    if (params.providerToken) {
      await SecureStore.setItemAsync(GCAL_PROVIDER_TOKEN_KEY, params.providerToken);
      const expiryMs = Date.now() + ((params.expiresInSeconds ?? 3500) * 1000);
      await SecureStore.setItemAsync(GCAL_PROVIDER_EXPIRY_KEY, String(expiryMs));
    }
    if (params.providerRefreshToken) {
      await SecureStore.setItemAsync(GCAL_PROVIDER_REFRESH_KEY, params.providerRefreshToken);
    }
  } catch (err) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn('[Auth] Failed storing Google provider tokens in SecureStore:', err);
    }
  }
}

export async function getGoogleProviderTokens(): Promise<{
  providerToken: string | null;
  providerRefreshToken: string | null;
  expiresAtMs: number | null;
}> {
  try {
    const [providerToken, providerRefreshToken, expiryStr] = await Promise.all([
      SecureStore.getItemAsync(GCAL_PROVIDER_TOKEN_KEY),
      SecureStore.getItemAsync(GCAL_PROVIDER_REFRESH_KEY),
      SecureStore.getItemAsync(GCAL_PROVIDER_EXPIRY_KEY),
    ]);
    return {
      providerToken,
      providerRefreshToken,
      expiresAtMs: expiryStr ? Number(expiryStr) : null,
    };
  } catch {
    return { providerToken: null, providerRefreshToken: null, expiresAtMs: null };
  }
}

export async function clearGoogleProviderTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(GCAL_PROVIDER_TOKEN_KEY).catch(() => {}),
    SecureStore.deleteItemAsync(GCAL_PROVIDER_REFRESH_KEY).catch(() => {}),
    SecureStore.deleteItemAsync(GCAL_PROVIDER_EXPIRY_KEY).catch(() => {}),
  ]);
}

/**
 * Automatically generates exp://... in Expo Go and mylifestack://... in standalone builds
 */
export const getAuthRedirectUri = (): string => {
  return AuthSession.makeRedirectUri({
    scheme: 'mylifestack',
    path: 'auth/callback',
    preferLocalhost: false,
  });
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: ExpoSecureStoreAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // Handled manually in useAuthStore
    flowType: 'pkce',
  },
});

/**
 * Safely returns the authenticated non-guest Supabase user, or null if guest / signed out.
 */
export async function getAuthenticatedSupabaseUser(): Promise<User | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data } = await supabase.auth.getSession();
    const user = data?.session?.user ?? null;
    if (!user || (user as any).is_anonymous || user.id === 'guest-user-12345' || user.id.startsWith('guest')) {
      return null;
    }
    return user;
  } catch {
    return null;
  }
}
