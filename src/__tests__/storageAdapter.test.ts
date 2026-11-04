import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStorageAdapter,
  CIPHER_KEY_STORAGE_NAME,
  isPkceKey,
  isRefreshTokenKey,
  type SecureStorageEngine,
  type StorageEngine,
} from '../utils/storageAdapter.ts';

function createMockSecureStore(): SecureStorageEngine & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItemAsync: async (key: string) => store.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      // Simulate Android 2048-byte limit
      if (Buffer.byteLength(value, 'utf8') > 2048) {
        throw new Error('Value is too large for SecureStore (> 2048 bytes on Android)');
      }
      store.set(key, value);
    },
    deleteItemAsync: async (key: string) => {
      store.delete(key);
    },
  };
}

function createMockAsyncStorage(): StorageEngine & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: async (key: string) => {
      store.delete(key);
    },
  };
}

test('StorageAdapter: PKCE verifier keys route to SecureStore and bypass AsyncStorage', async () => {
  const mockSecure = createMockSecureStore();
  const mockAsync = createMockAsyncStorage();
  const adapter = createStorageAdapter({
    secureStore: mockSecure,
    asyncStorage: mockAsync,
    devMode: false,
  });

  const pkceKey = 'sb-testproject-auth-token-code-verifier';
  assert.equal(isPkceKey(pkceKey), true);

  const verifierValue = 'e9c7a20b8e7341d1a89f921f043bc9281a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d';
  await adapter.setItem(pkceKey, verifierValue);

  // Verifier must be in SecureStore (< 200 bytes)
  assert.equal(mockSecure.store.has(pkceKey), true);
  assert.equal(await mockSecure.getItemAsync(pkceKey), verifierValue);

  // Verifier must NOT be in AsyncStorage
  assert.equal(mockAsync.store.has(pkceKey), false);

  // getItem must read it back from SecureStore
  const retrieved = await adapter.getItem(pkceKey);
  assert.equal(retrieved, verifierValue);
});

test('StorageAdapter: Refresh token keys route to SecureStore', async () => {
  const mockSecure = createMockSecureStore();
  const mockAsync = createMockAsyncStorage();
  const adapter = createStorageAdapter({
    secureStore: mockSecure,
    asyncStorage: mockAsync,
    devMode: false,
  });

  const tokenKey = 'my_custom_refresh_token';
  assert.equal(isRefreshTokenKey(tokenKey), true);

  await adapter.setItem(tokenKey, 'rt-secret-value-12345');
  assert.equal(mockSecure.store.has(tokenKey), true);
  assert.equal(mockAsync.store.has(tokenKey), false);

  const retrieved = await adapter.getItem(tokenKey);
  assert.equal(retrieved, 'rt-secret-value-12345');
});

test('StorageAdapter: Encrypted-Blob pattern for large sessions (>2048 bytes)', async () => {
  const mockSecure = createMockSecureStore();
  const mockAsync = createMockAsyncStorage();
  const adapter = createStorageAdapter({
    secureStore: mockSecure,
    asyncStorage: mockAsync,
    devMode: false,
  });

  // Create a large realistic Supabase session with Google OAuth metadata (> 2500 bytes)
  const largeSession = JSON.stringify({
    access_token: 'mock-access-token-12345',
    refresh_token: 'mock-refresh-token-67890',
    expires_in: 3600,
    user: {
      id: 'usr-11111111-2222-3333-4444-555555555555',
      email: 'user@example.com',
      user_metadata: {
        avatar_url: 'https://lh3.googleusercontent.com/a/'.padEnd(2200, 'A'),
        full_name: 'Test Mobile User',
      },
    },
  });

  assert.ok(Buffer.byteLength(largeSession, 'utf8') > 2200, 'Session payload exceeds Android 2048-byte limit');

  const sessionKey = 'sb-myproject-auth-token';
  await adapter.setItem(sessionKey, largeSession);

  // 1. Master cipher key must be generated in SecureStore and must be small (< 100 bytes)
  assert.equal(mockSecure.store.has(CIPHER_KEY_STORAGE_NAME), true);
  const masterKey = await mockSecure.getItemAsync(CIPHER_KEY_STORAGE_NAME);
  assert.ok(masterKey && masterKey.length === 64, 'Master key must be a 64-hex-char 256-bit key');

  // 2. Refresh token must be mirrored in SecureStore for fast access
  const mirroredKey = `${sessionKey}__refresh_token`;
  assert.equal(mockSecure.store.has(mirroredKey), true);
  assert.equal(await mockSecure.getItemAsync(mirroredKey), 'mock-refresh-token-67890');

  // 3. Ciphertext blob must be in AsyncStorage (not raw plaintext)
  assert.equal(mockAsync.store.has(sessionKey), true);
  const rawCiphertext = await mockAsync.getItem(sessionKey);
  assert.ok(rawCiphertext !== null);
  assert.ok(!rawCiphertext.includes('usr-11111111'), 'AsyncStorage must NOT contain plaintext session');
  const envelope = JSON.parse(rawCiphertext);
  assert.equal(envelope.v, 1);
  assert.ok(envelope.iv && envelope.ct && envelope.tag);

  // 4. getItem must decrypt and return the exact original session JSON
  const decrypted = await adapter.getItem(sessionKey);
  assert.equal(decrypted, largeSession);
});

test('StorageAdapter: Decryption failure or tampering returns null (never stale value)', async () => {
  const mockSecure = createMockSecureStore();
  const mockAsync = createMockAsyncStorage();
  const adapter = createStorageAdapter({
    secureStore: mockSecure,
    asyncStorage: mockAsync,
    devMode: false,
  });

  const sessionKey = 'sb-test-auth-token';
  await adapter.setItem(sessionKey, JSON.stringify({ access_token: 'secret-token' }));

  // Tamper with the ciphertext envelope in AsyncStorage
  const rawCiphertext = (await mockAsync.getItem(sessionKey))!;
  const tamperedEnvelope = JSON.parse(rawCiphertext);
  tamperedEnvelope.ct = 'corrupted_ciphertext_data';
  await mockAsync.setItem(sessionKey, JSON.stringify(tamperedEnvelope));

  // Must return null, never throw or return stale/corrupted credentials
  const result = await adapter.getItem(sessionKey);
  assert.equal(result, null);
});

test('StorageAdapter: Missing key returns null', async () => {
  const mockSecure = createMockSecureStore();
  const mockAsync = createMockAsyncStorage();
  const adapter = createStorageAdapter({
    secureStore: mockSecure,
    asyncStorage: mockAsync,
    devMode: false,
  });

  assert.equal(await adapter.getItem('missing_key'), null);
});

test('StorageAdapter: removeItem clears AsyncStorage and mirrored refresh token in SecureStore', async () => {
  const mockSecure = createMockSecureStore();
  const mockAsync = createMockAsyncStorage();
  const adapter = createStorageAdapter({
    secureStore: mockSecure,
    asyncStorage: mockAsync,
    devMode: false,
  });

  const sessionKey = 'sb-active-session';
  await adapter.setItem(sessionKey, JSON.stringify({ refresh_token: 'rt-123' }));
  assert.equal(mockAsync.store.has(sessionKey), true);
  assert.equal(mockSecure.store.has(`${sessionKey}__refresh_token`), true);

  await adapter.removeItem(sessionKey);
  assert.equal(mockAsync.store.has(sessionKey), false);
  assert.equal(mockSecure.store.has(`${sessionKey}__refresh_token`), false);
});

