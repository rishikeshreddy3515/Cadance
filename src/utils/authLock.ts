export function getCodeHash(code: string): string {
  if (!code) return '';
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    const char = code.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
}

export const CONSUMED_CODES_STORAGE_KEY = 'cadence_consumed_auth_codes';
export const MAX_CONSUMED_CODES = 20;

export interface KeyValueStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

/**
 * Checks whether an authorization code was already consumed (persisted across Android Activity recreations).
 */
export async function isCodeConsumed(
  code: string,
  storageEngine: { getItem: (k: string) => Promise<string | null> }
): Promise<boolean> {
  try {
    const stored = await storageEngine.getItem(CONSUMED_CODES_STORAGE_KEY);
    if (!stored) return false;
    const list: string[] = JSON.parse(stored);
    return Array.isArray(list) && list.includes(code);
  } catch {
    return false;
  }
}

/**
 * Persists an authorization code as consumed to storage, retaining at most MAX_CONSUMED_CODES.
 */
export async function markCodeConsumed(
  code: string,
  storageEngine: KeyValueStorage
): Promise<void> {
  try {
    const stored = await storageEngine.getItem(CONSUMED_CODES_STORAGE_KEY);
    let list: string[] = [];
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) list = parsed;
      } catch {}
    }
    if (!list.includes(code)) {
      list.push(code);
      if (list.length > MAX_CONSUMED_CODES) {
        list = list.slice(list.length - MAX_CONSUMED_CODES);
      }
      await storageEngine.setItem(CONSUMED_CODES_STORAGE_KEY, JSON.stringify(list));
    }
  } catch (err) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn('[Auth] Error persisting consumed code to storage:', err);
    }
  }
}

/**
 * In-flight promise map keyed by authorization code.
 * Ensures concurrent callers (e.g. WebBrowser resolution + Linking intent) share a single exchange.
 */
export const inFlightCodeExchanges = new Map<string, Promise<boolean>>();

export interface CodeExchangeDeps {
  code: string;
  channel: string;
  inFlightMap: Map<string, Promise<boolean>>;
  isConsumed: (code: string) => Promise<boolean>;
  markConsumed: (code: string) => Promise<void>;
  exchangeCode: (code: string) => Promise<{ session: any; error: any }>;
  onSuccess: (session: any) => Promise<void>;
  onFailure: (errorMessage: string) => void;
  devMode?: boolean;
}

/**
 * Atomic authorization code exchange coordinator:
 * 1. Dev-only logging of channel + timestamp + code hash (never the raw code).
 * 2. Checks persistent storage for already consumed codes.
 * 3. Shares an in-flight Promise across concurrent callers.
 */
export async function processAuthCodeExchange(deps: CodeExchangeDeps): Promise<boolean> {
  const {
    code,
    channel,
    inFlightMap,
    isConsumed,
    markConsumed,
    exchangeCode,
    onSuccess,
    onFailure,
    devMode = typeof __DEV__ !== 'undefined' ? __DEV__ : false,
  } = deps;

  const codeHash = getCodeHash(code);
  const timestamp = new Date().toISOString();

  // Dev-only logging: channel + timestamp + code hash (never the code itself)
  if (devMode) {
    console.log(`[Auth] [${channel}] timestamp=${timestamp} codeHash=${codeHash}`);
  }

  // 1. Replay / Repeat protection via persistent storage
  const consumed = await isConsumed(code);
  if (consumed) {
    if (devMode) {
      console.log(`[Auth] [${channel}] timestamp=${timestamp} codeHash=${codeHash} - repeat code ignored`);
    }
    return true;
  }

  // 2. Share in-flight exchange if another channel is currently exchanging this code
  const existingPromise = inFlightMap.get(code);
  if (existingPromise) {
    if (devMode) {
      console.log(`[Auth] [${channel}] timestamp=${timestamp} codeHash=${codeHash} - sharing in-flight exchange`);
    }
    return await existingPromise;
  }

  // 3. Initiate single exchange promise
  const exchangePromise = (async (): Promise<boolean> => {
    try {
      const { session, error } = await exchangeCode(code);
      if (error) {
        if (devMode) {
          console.warn('[Auth] Code exchange error:', error.message || error);
        }
        onFailure(error.message || 'Code exchange failed');
        return false;
      }

      if (session) {
        if (devMode) {
          console.log('[Auth] Session established successfully via PKCE');
        }
        await markConsumed(code);
        await onSuccess(session);
        return true;
      }

      return false;
    } catch (err: any) {
      if (devMode) {
        console.warn('[Auth] Exception exchanging auth code:', err?.message || err);
      }
      onFailure(err?.message || 'Authentication failed');
      return false;
    } finally {
      inFlightMap.delete(code);
    }
  })();

  inFlightMap.set(code, exchangePromise);
  return await exchangePromise;
}

