import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCodeHash,
  isCodeConsumed,
  markCodeConsumed,
  processAuthCodeExchange,
  CONSUMED_CODES_STORAGE_KEY,
  MAX_CONSUMED_CODES,
  type KeyValueStorage,
} from '../utils/authLock.ts';

function createMockStorage(): KeyValueStorage & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

test('AuthLock: getCodeHash produces deterministic non-reversible hex hash', () => {
  const secretCode = 'super_secret_pkce_auth_code_9876543210';
  const hash1 = getCodeHash(secretCode);
  const hash2 = getCodeHash(secretCode);

  assert.equal(hash1, hash2, 'Hash must be deterministic');
  assert.equal(hash1.length, 8, 'Hash must be 8 hex characters');
  assert.ok(!hash1.includes('super_secret'), 'Hash must not leak code plaintext');
  assert.notEqual(getCodeHash('code_a'), getCodeHash('code_b'), 'Different codes must have different hashes');
});

test('AuthLock: isCodeConsumed and markCodeConsumed manage persistent history with FIFO limit', async () => {
  const mockStorage = createMockStorage();

  const code1 = 'auth_code_alpha';
  assert.equal(await isCodeConsumed(code1, mockStorage), false);

  await markCodeConsumed(code1, mockStorage);
  assert.equal(await isCodeConsumed(code1, mockStorage), true);

  // Storing duplicate code does not duplicate entries
  await markCodeConsumed(code1, mockStorage);
  const storedList: string[] = JSON.parse((await mockStorage.getItem(CONSUMED_CODES_STORAGE_KEY))!);
  assert.equal(storedList.filter((c) => c === code1).length, 1);

  // Exceeding MAX_CONSUMED_CODES prunes oldest (FIFO)
  for (let i = 0; i < 25; i++) {
    await markCodeConsumed(`code_batch_${i}`, mockStorage);
  }

  const prunedList: string[] = JSON.parse((await mockStorage.getItem(CONSUMED_CODES_STORAGE_KEY))!);
  assert.equal(prunedList.length, MAX_CONSUMED_CODES);
  assert.equal(await isCodeConsumed(code1, mockStorage), false, 'Oldest code should be pruned');
  assert.equal(await isCodeConsumed('code_batch_24', mockStorage), true, 'Newest code must be preserved');
});

test('AuthLock: Concurrent callers with the same code share one exchange Promise', async () => {
  const mockStorage = createMockStorage();
  const inFlightMap = new Map<string, Promise<boolean>>();

  let exchangeCallCount = 0;
  const mockExchangeCode = async (_code: string) => {
    exchangeCallCount++;
    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 50));
    return {
      session: { access_token: 'at-123', user: { id: 'usr-123' } },
      error: null,
    };
  };

  const sharedCode = 'shared_pkce_code_xyz';
  let successCount = 0;

  // Caller A: arrives via WebBrowser resolution
  const callerA = processAuthCodeExchange({
    code: sharedCode,
    channel: 'web_browser',
    inFlightMap,
    isConsumed: (c) => isCodeConsumed(c, mockStorage),
    markConsumed: (c) => markCodeConsumed(c, mockStorage),
    exchangeCode: mockExchangeCode,
    onSuccess: async () => {
      successCount++;
    },
    onFailure: () => {},
    devMode: false,
  });

  // Caller B: arrives concurrently via Linking intent
  const callerB = processAuthCodeExchange({
    code: sharedCode,
    channel: 'deep_link_listener',
    inFlightMap,
    isConsumed: (c) => isCodeConsumed(c, mockStorage),
    markConsumed: (c) => markCodeConsumed(c, mockStorage),
    exchangeCode: mockExchangeCode,
    onSuccess: async () => {
      successCount++;
    },
    onFailure: () => {},
    devMode: false,
  });

  const [resA, resB] = await Promise.all([callerA, callerB]);

  assert.equal(resA, true);
  assert.equal(resB, true);
  assert.equal(exchangeCallCount, 1, 'Supabase exchangeCode must be called EXACTLY ONCE for concurrent requests');
  assert.equal(successCount, 1, 'onSuccess must be called once');
  assert.equal(inFlightMap.size, 0, 'inFlightMap must be cleaned up after exchange completes');

  // Verify the code is now marked consumed in persistent storage
  assert.equal(await isCodeConsumed(sharedCode, mockStorage), true);
});

test('AuthLock: Repeat consumed code is ignored without calling Supabase', async () => {
  const mockStorage = createMockStorage();
  const inFlightMap = new Map<string, Promise<boolean>>();

  const consumedCode = 'previously_consumed_code';
  await markCodeConsumed(consumedCode, mockStorage);

  let exchangeCalled = false;
  const result = await processAuthCodeExchange({
    code: consumedCode,
    channel: 'initial_url',
    inFlightMap,
    isConsumed: (c) => isCodeConsumed(c, mockStorage),
    markConsumed: (c) => markCodeConsumed(c, mockStorage),
    exchangeCode: async () => {
      exchangeCalled = true;
      return { session: null, error: null };
    },
    onSuccess: async () => {},
    onFailure: () => {},
    devMode: false,
  });

  assert.equal(result, true, 'Repeat code must resolve cleanly');
  assert.equal(exchangeCalled, false, 'Exchange function must NOT be called for previously consumed code');
});

test('AuthLock: Dev-only logging outputs channel, timestamp, and codeHash without leaking raw code', async () => {
  const mockStorage = createMockStorage();
  const inFlightMap = new Map<string, Promise<boolean>>();

  const rawSecretCode = 'super_secret_single_use_auth_token_9999';
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: any[]) => {
    logs.push(args.join(' '));
  };

  try {
    await processAuthCodeExchange({
      code: rawSecretCode,
      channel: 'web_browser',
      inFlightMap,
      isConsumed: (c) => isCodeConsumed(c, mockStorage),
      markConsumed: (c) => markCodeConsumed(c, mockStorage),
      exchangeCode: async () => ({
        session: { access_token: 'tok' },
        error: null,
      }),
      onSuccess: async () => {},
      onFailure: () => {},
      devMode: true,
    });
  } finally {
    console.log = originalLog;
  }

  assert.ok(logs.length > 0, 'Dev mode must produce logs');
  const loggedText = logs.join('\n');

  // Must include channel and codeHash
  assert.ok(loggedText.includes('[Auth] [web_browser]'));
  assert.ok(loggedText.includes(`codeHash=${getCodeHash(rawSecretCode)}`));

  // Must NEVER include the raw secret code
  assert.ok(!loggedText.includes(rawSecretCode), 'Logs must NEVER contain the raw auth code');
});

test('AuthLock: Failure in exchangeCode triggers onFailure and cleans inFlightMap', async () => {
  const mockStorage = createMockStorage();
  const inFlightMap = new Map<string, Promise<boolean>>();

  let reportedError = '';
  const failingCode = 'bad_auth_code_fail';

  const result = await processAuthCodeExchange({
    code: failingCode,
    channel: 'manual',
    inFlightMap,
    isConsumed: (c) => isCodeConsumed(c, mockStorage),
    markConsumed: (c) => markCodeConsumed(c, mockStorage),
    exchangeCode: async () => ({
      session: null,
      error: new Error('invalid_grant: flow state expired'),
    }),
    onSuccess: async () => {},
    onFailure: (msg) => {
      reportedError = msg;
    },
    devMode: false,
  });

  assert.equal(result, false);
  assert.ok(reportedError.includes('invalid_grant'));
  assert.equal(inFlightMap.size, 0, 'inFlightMap must be cleared on failure so future attempts are not locked');
  assert.equal(await isCodeConsumed(failingCode, mockStorage), false, 'Failed code should not be marked consumed');
});

