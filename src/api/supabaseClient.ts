import 'react-native-url-polyfill/auto';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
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

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

export const isSupabaseConfigured = (): boolean => {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && key && url.trim().length > 0 && key.trim().length > 0);
};

/**
 * Custom storage adapter for Supabase implementing the Encrypted-Blob Pattern:
 * - PKCE code-verifier and refresh tokens are stored in SecureStore (< 200 bytes).
 * - Full session payloads are encrypted using a 256-bit key from SecureStore and saved in AsyncStorage.
 * - Resolves Android 2048-byte SecureStore truncation.
 * - Logs errors in __DEV__ and never returns stale values.
 */
export const ExpoSecureStoreAdapter = createStorageAdapter({
  secureStore: SecureStore,
  asyncStorage: AsyncStorage,
});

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
    detectSessionInUrl: false, // Handled manually in AuthScreen
    flowType: 'pkce',
  },
});
