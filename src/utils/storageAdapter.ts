import {
  generateRandomKeyHex,
  encryptPayload,
  decryptPayload,
} from './cryptoStorage.ts';

export const CIPHER_KEY_STORAGE_NAME = 'cadence_session_master_cipher_key';

/**
 * Checks if key represents PKCE state (code verifier or flow index).
 */
export function isPkceKey(key: string): boolean {
  return key.includes('code-verifier') || key.includes('pkce');
}

/**
 * Checks if key represents a refresh token directly.
 */
export function isRefreshTokenKey(key: string): boolean {
  return key.includes('refresh_token') || key.includes('refreshToken');
}

export interface StorageEngine {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export interface SecureStorageEngine {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
}

/**
 * Factory for the Encrypted-Blob Storage Adapter:
 * - PKCE code-verifier and refresh tokens stored directly in SecureStore (< 200 bytes).
 * - Full session payloads encrypted using 256-bit key from SecureStore and saved in AsyncStorage.
 * - Resolves Android 2048-byte SecureStore truncation.
 * - Errors logged in __DEV__ only (no silent swallowing).
 * - Never returns stale values (returns null on decrypt failure / missing data).
 */
export function createStorageAdapter(deps: {
  secureStore: SecureStorageEngine;
  asyncStorage: StorageEngine;
  devMode?: boolean;
}) {
  const { secureStore, asyncStorage } = deps;
  const isDev = deps.devMode ?? (typeof __DEV__ !== 'undefined' ? __DEV__ : false);

  async function getOrCreateMasterCipherKey(): Promise<string> {
    try {
      const existingKey = await secureStore.getItemAsync(CIPHER_KEY_STORAGE_NAME);
      if (existingKey && existingKey.length >= 32) {
        return existingKey;
      }
      const newKey = generateRandomKeyHex();
      await secureStore.setItemAsync(CIPHER_KEY_STORAGE_NAME, newKey);
      return newKey;
    } catch (err) {
      if (isDev) {
        console.warn('[StorageAdapter] Error managing master cipher key in SecureStore:', err);
      }
      throw err;
    }
  }

  return {
    getItem: async (key: string): Promise<string | null> => {
      try {
        if (isPkceKey(key) || isRefreshTokenKey(key)) {
          return await secureStore.getItemAsync(key);
        }

        // Full session or other values stored via encrypted blob in AsyncStorage
        const ciphertext = await asyncStorage.getItem(key);
        if (ciphertext === null) {
          return null;
        }

        // Decrypt ciphertext using master key from SecureStore
        const masterKey = await getOrCreateMasterCipherKey();
        const decrypted = await decryptPayload(ciphertext, masterKey);
        if (decrypted === null) {
          if (isDev) {
            console.warn(`[StorageAdapter] Failed to decrypt data for key "${key}". Returning null (never return stale value).`);
          }
          return null;
        }

        return decrypted;
      } catch (err) {
        if (isDev) {
          console.warn(`[StorageAdapter] getItem error for key "${key}":`, err);
        }
        // Never return a stale value on failure
        return null;
      }
    },

    setItem: async (key: string, value: string): Promise<void> => {
      try {
        if (isPkceKey(key) || isRefreshTokenKey(key)) {
          await secureStore.setItemAsync(key, value);
          return;
        }

        // Extract and mirror refresh token into SecureStore if present
        try {
          if (value.startsWith('{')) {
            const parsed = JSON.parse(value);
            if (parsed?.refresh_token) {
              await secureStore.setItemAsync(`${key}__refresh_token`, parsed.refresh_token);
            }
          }
        } catch {
          // Non-JSON string, proceed to encrypted blob
        }

        // Encrypted-blob pattern: encrypt payload with master key and store in AsyncStorage
        const masterKey = await getOrCreateMasterCipherKey();
        const ciphertext = await encryptPayload(value, masterKey);
        await asyncStorage.setItem(key, ciphertext);
      } catch (err) {
        if (isDev) {
          console.warn(`[StorageAdapter] setItem error for key "${key}":`, err);
        }
        throw err;
      }
    },

    removeItem: async (key: string): Promise<void> => {
      try {
        if (isPkceKey(key) || isRefreshTokenKey(key)) {
          await secureStore.deleteItemAsync(key);
          return;
        }

        await asyncStorage.removeItem(key);
        await secureStore.deleteItemAsync(`${key}__refresh_token`).catch(() => {});
      } catch (err) {
        if (isDev) {
          console.warn(`[StorageAdapter] removeItem error for key "${key}":`, err);
        }
        throw err;
      }
    },
  };
}
