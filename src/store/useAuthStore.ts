import { create } from 'zustand';
import { AppState, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import {
  supabase,
  isSupabaseConfigured,
  getAuthRedirectUri,
  saveGoogleProviderTokens,
  clearGoogleProviderTokens,
} from '../api/supabaseClient';
import { storage, STORAGE_KEYS } from '../utils/storage';
import { getDeviceTimezone } from '../utils/timezone';
import { migrateGuestDataToAccount } from '../services/guestMigration';
import { GUEST_CALENDAR_STORAGE_KEY } from '../api/calendarService';
import {
  getCodeHash,
  CONSUMED_CODES_STORAGE_KEY,
  MAX_CONSUMED_CODES,
  isCodeConsumed,
  markCodeConsumed,
  inFlightCodeExchanges,
  processAuthCodeExchange,
  type CodeExchangeDeps,
} from '../utils/authLock';

WebBrowser.maybeCompleteAuthSession();

export {
  getCodeHash,
  CONSUMED_CODES_STORAGE_KEY,
  MAX_CONSUMED_CODES,
  isCodeConsumed,
  markCodeConsumed,
  inFlightCodeExchanges,
  processAuthCodeExchange,
  type CodeExchangeDeps,
};

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

export interface UserProfile {
  id: string;
  email?: string;
  fullName?: string;
  avatarUrl?: string;
  timezone?: string;
  isGuest?: boolean;
  has_completed_onboarding?: boolean;
  [key: string]: any;
}

const GUEST_USER: User = {
  id: 'guest-user-12345',
  app_metadata: { provider: 'guest' },
  user_metadata: {
    fullName: 'Guest Explorer',
    isGuest: true,
  },
  aud: 'authenticated',
  created_at: new Date().toISOString(),
  email: 'guest@lifestack.app',
} as User;

const GUEST_PROFILE: UserProfile = {
  id: 'guest-user-12345',
  email: 'guest@lifestack.app',
  fullName: 'Guest Explorer',
  timezone: getDeviceTimezone(),
  isGuest: true,
};

export interface AuthState {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  error: string | null;
  isLoading: boolean;
  isGoogleSignInInProgress: boolean;
  initialize: () => Promise<() => void>;
  signInWithPassword: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpWithPassword: (
    email: string,
    password: string
  ) => Promise<{ error: Error | null; user: User | null; needsEmailConfirmation?: boolean }>;
  resetPasswordForEmail: (email: string) => Promise<{ error: Error | null }>;
  signInWithGoogle: () => Promise<{ error: Error | null; cancelled?: boolean }>;
  signInAsGuest: () => Promise<void>;
  openAuthScreen: () => void;
  signOut: () => Promise<void>;
  clearError: () => void;
  setError: (error: string | null) => void;
}

/**
 * Only stores non-secret userId identifier in AsyncStorage; JWTs & refresh tokens stay strictly inside
 * SecureStore + Encrypted-Blob ExpoSecureStoreAdapter. Cleans up any legacy plaintext token keys.
 */
const syncSessionToStorage = async (session: Session | null) => {
  // Always scrub legacy unencrypted token keys from AsyncStorage
  await Promise.all([
    storage.remove(STORAGE_KEYS.userToken),
    storage.remove(STORAGE_KEYS.refreshToken),
  ]);

  if (session?.user?.id) {
    await Promise.all([
      storage.set(STORAGE_KEYS.userId, session.user.id),
      storage.remove('isGuest'),
    ]);

    const anySession = session as any;
    if (anySession.provider_token || anySession.provider_refresh_token) {
      await saveGoogleProviderTokens({
        providerToken: anySession.provider_token,
        providerRefreshToken: anySession.provider_refresh_token,
      });
    }
  } else {
    await storage.remove(STORAGE_KEYS.userId);
  }
};

/**
 * Parses parameters from both query string and hash fragment of incoming auth URLs.
 */
const extractParamsFromUrl = (urlString: string): Map<string, string> => {
  const params = new Map<string, string>();
  if (!urlString) return params;

  const segments = urlString.split(/[?#]/);
  for (let i = 1; i < segments.length; i++) {
    const pairStrings = segments[i].split('&');
    for (const pair of pairStrings) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      if (eqIdx !== -1) {
        const key = decodeURIComponent(pair.substring(0, eqIdx));
        const val = decodeURIComponent(pair.substring(eqIdx + 1));
        params.set(key, val);
      } else {
        params.set(decodeURIComponent(pair), '');
      }
    }
  }
  return params;
};

/**
 * Seeds profile metadata and triggers one-time guest-to-cloud migration for REAL authenticated users only.
 * Never seeds synthetic/fake biometrics (Sleep/HRV/Readiness) and never runs for Guest users.
 */
export const ensureUserSeeded = async (user: User | null): Promise<void> => {
  if (
    !user ||
    user.id === 'guest-user-12345' ||
    user.id.startsWith('guest') ||
    (user as any).is_anonymous ||
    !isSupabaseConfigured()
  ) {
    return;
  }

  const timeZone = getDeviceTimezone();

  try {
    // 1. Upsert public.profiles with live IANA timezone
    try {
      await supabase.from('profiles').upsert(
        {
          id: user.id,
          email: user.email,
          full_name: user.user_metadata?.fullName || user.user_metadata?.full_name || 'Cadence User',
          avatar_url: user.user_metadata?.avatar_url || null,
          timezone: timeZone,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    } catch (profileErr: any) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.log('[Auth] Profile upsert note:', profileErr?.message);
      }
    }

    // 2. Migrate any locally created guest tasks/routine into this real account
    await migrateGuestDataToAccount(user.id);

    // 3. Ensure public.routines row exists if migration didn't already create one
    try {
      const { data: routineData } = await supabase
        .from('routines')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!routineData) {
        await supabase.from('routines').insert({
          user_id: user.id,
          wake_time: '06:30:00',
          sleep_time: '22:30:00',
          wind_down_time: '21:30:00',
          peak_start: '08:30:00',
          peak_end: '11:00:00',
          slump_start: '13:00:00',
          slump_end: '15:30:00',
          caffeine_cutoff: '14:00:00',
          second_wind_start: '16:30:00',
          second_wind_end: '18:00:00',
          chronotype: 'MODERATE',
          selected_boosters: ['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'],
        });
      }
    } catch (routineErr: any) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.log('[Auth] Routine seed note:', routineErr?.message);
      }
    }

    // 4. Refresh app stores cleanly for this user
    try {
      const [{ useEnergyStore }, { useTaskStore }, { useCalendarStore }] = await Promise.all([
        import('./useEnergyStore'),
        import('./useTaskStore'),
        import('./useCalendarStore'),
      ]);
      await Promise.all([
        useEnergyStore.getState().fetchRoutine(user.id),
        useEnergyStore.getState().fetchDailyBiometrics(),
        useTaskStore.getState().fetchTasks(),
        useCalendarStore.getState().fetchCalendarData(),
      ]);
    } catch {}
  } catch (seedErr) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.log('[Auth] User seed non-blocking warning:', seedErr);
    }
  }
};

const processedAuthUrls = new Set<string>();
export type AuthChannel = 'web_browser' | 'deep_link_listener' | 'initial_url' | 'manual';

export const handleAuthUrl = async (
  url: string,
  set: (state: Partial<AuthState>) => void,
  channel: AuthChannel = 'manual'
): Promise<boolean> => {
  if (!url) return false;

  const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false;
  const params = extractParamsFromUrl(url);
  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  const otpType = params.get('type');
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const rawError = params.get('error_description') || params.get('error');

  // 1. Single-use PKCE Authorization Code Flow
  if (code) {
    return await processAuthCodeExchange({
      code,
      channel,
      inFlightMap: inFlightCodeExchanges,
      isConsumed: (c) => isCodeConsumed(c, AsyncStorage),
      markConsumed: (c) => markCodeConsumed(c, AsyncStorage),
      exchangeCode: async (c) => {
        const { data, error } = await supabase.auth.exchangeCodeForSession(c);
        return { session: data?.session, error };
      },
      onSuccess: async (session) => {
        await syncSessionToStorage(session);
        await ensureUserSeeded(session.user);
        set({
          status: 'authenticated',
          session,
          user: session.user,
          profile: session.user
            ? {
                id: session.user.id,
                email: session.user.email,
                timezone: getDeviceTimezone(),
                ...session.user.user_metadata,
                isGuest: false,
              }
            : null,
          isLoading: false,
          isGoogleSignInInProgress: false,
          error: null,
        });
      },
      onFailure: (errorMessage) => {
        set({
          error: errorMessage,
          isLoading: false,
          isGoogleSignInInProgress: false,
        });
      },
      devMode: isDev,
    });
  }

  // 1b. Email confirmation / password recovery token_hash OTP verification
  if (tokenHash && otpType && !processedAuthUrls.has(url)) {
    processedAuthUrls.add(url);
    try {
      const { data: otpData, error: otpError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType as any,
      });
      if (otpError) {
        set({ error: otpError.message, isLoading: false, isGoogleSignInInProgress: false });
        return false;
      }
      if (otpData.session && otpData.user) {
        await syncSessionToStorage(otpData.session);
        await ensureUserSeeded(otpData.user);
        set({
          status: 'authenticated',
          session: otpData.session,
          user: otpData.user,
          profile: {
            id: otpData.user.id,
            email: otpData.user.email,
            timezone: getDeviceTimezone(),
            ...otpData.user.user_metadata,
            isGuest: false,
          },
          isLoading: false,
          isGoogleSignInInProgress: false,
          error: null,
        });
        return true;
      }
    } catch (err: any) {
      set({
        error: err?.message || 'Failed to verify authentication link',
        isLoading: false,
        isGoogleSignInInProgress: false,
      });
      return false;
    }
  }

  // 2. Auth Callback Errors
  if (rawError) {
    const readableError = decodeURIComponent(rawError).replace(/\+/g, ' ');
    if (isDev) {
      console.warn(
        `[Auth] [${channel}] timestamp=${new Date().toISOString()} Auth callback returned error:`,
        readableError
      );
    }

    let userFacingError = readableError;
    if (
      readableError.toLowerCase().includes('state not found') ||
      readableError.toLowerCase().includes('expired')
    ) {
      userFacingError =
        'Google authentication state expired or was already completed. Please tap sign-in again, or use Demo Account.';
    }

    set({ error: userFacingError, isLoading: false, isGoogleSignInInProgress: false });
    return false;
  }

  if (processedAuthUrls.has(url)) {
    return true;
  }
  processedAuthUrls.add(url);
  if (processedAuthUrls.size > 25) {
    const first = processedAuthUrls.values().next().value;
    if (first) processedAuthUrls.delete(first);
  }

  // 3. Direct Access / Refresh Token Flow
  if (accessToken && refreshToken) {
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (sessionError) {
        set({ error: sessionError.message, isLoading: false, isGoogleSignInInProgress: false });
        return false;
      }

      if (sessionData.session) {
        await syncSessionToStorage(sessionData.session);
        await ensureUserSeeded(sessionData.user);
        set({
          status: 'authenticated',
          session: sessionData.session,
          user: sessionData.user,
          profile: sessionData.user
            ? {
                id: sessionData.user.id,
                email: sessionData.user.email,
                timezone: getDeviceTimezone(),
                ...sessionData.user.user_metadata,
                isGuest: false,
              }
            : null,
          isLoading: false,
          isGoogleSignInInProgress: false,
          error: null,
        });
        return true;
      }
    } catch (err: any) {
      set({
        error: err?.message || 'Failed to establish session',
        isLoading: false,
        isGoogleSignInInProgress: false,
      });
      return false;
    }
  }

  return false;
};

let appStateSubscription: { remove: () => void } | null = null;

export const setupAppStateAutoRefresh = (): (() => void) => {
  if (appStateSubscription) {
    return () => {
      if (appStateSubscription) {
        appStateSubscription.remove();
        appStateSubscription = null;
      }
    };
  }

  appStateSubscription = AppState.addEventListener('change', (state: AppStateStatus) => {
    if (!isSupabaseConfigured()) return;
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });

  return () => {
    if (appStateSubscription) {
      appStateSubscription.remove();
      appStateSubscription = null;
    }
  };
};

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'authenticated', // Guest-first exploration by default so onboarding is immediate
  session: null,
  user: GUEST_USER,
  profile: GUEST_PROFILE,
  error: null,
  isLoading: false,
  isGoogleSignInInProgress: false,

  openAuthScreen: () => set({ status: 'unauthenticated' }),
  clearError: () => set({ error: null }),
  setError: (error: string | null) => set({ error }),

  initialize: async () => {
    const cleanupAppState = setupAppStateAutoRefresh();

    try {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) {
        await handleAuthUrl(initialUrl, set, 'initial_url');
      }
    } catch (linkErr) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[Auth] Error checking initial deep link:', linkErr);
      }
    }

    const linkSubscription = Linking.addEventListener('url', async ({ url }) => {
      await handleAuthUrl(url, set, 'deep_link_listener');
    });

    if (isSupabaseConfigured()) {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user) {
          await syncSessionToStorage(session);
          const currentProfile = get().profile;
          set({
            status: 'authenticated',
            session,
            user: session.user,
            profile: {
              ...(currentProfile && !currentProfile.isGuest ? currentProfile : {}),
              id: session.user.id,
              email: session.user.email,
              timezone: getDeviceTimezone(),
              ...session.user.user_metadata,
              isGuest: false,
            },
            isLoading: false,
            error: null,
          });
        }
      } catch (err: any) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('[Auth] Error checking session, staying in guest mode:', err);
        }
      }

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (session?.user) {
          await syncSessionToStorage(session);
          const currentProfile = get().profile;
          set({
            status: 'authenticated',
            session,
            user: session.user,
            profile: {
              ...(currentProfile && !currentProfile.isGuest ? currentProfile : {}),
              id: session.user.id,
              email: session.user.email,
              timezone: getDeviceTimezone(),
              ...session.user.user_metadata,
              isGuest: false,
            },
            isLoading: false,
            error: null,
          });
        } else if (event === 'SIGNED_OUT') {
          await syncSessionToStorage(null);
          await clearGoogleProviderTokens();
          set({
            status: 'authenticated',
            session: null,
            user: GUEST_USER,
            profile: GUEST_PROFILE,
            isLoading: false,
          });
        }
      });

      return () => {
        subscription.unsubscribe();
        linkSubscription.remove();
        cleanupAppState();
      };
    }

    return () => {
      linkSubscription.remove();
      cleanupAppState();
    };
  },

  signInWithPassword: async (email: string, password: string) => {
    set({ isLoading: true, error: null });

    if (!isSupabaseConfigured()) {
      const msg =
        'Supabase credentials missing. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env';
      set({ isLoading: false, error: msg });
      return { error: new Error(msg) };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.session || !data.user) {
        const msg = error?.message || 'Unable to sign in with email and password.';
        set({ error: msg, isLoading: false });
        return { error: error || new Error(msg) };
      }

      await syncSessionToStorage(data.session);
      await ensureUserSeeded(data.user);

      set({
        status: 'authenticated',
        session: data.session,
        user: data.user,
        profile: {
          id: data.user.id,
          email: data.user.email,
          timezone: getDeviceTimezone(),
          ...data.user.user_metadata,
          isGuest: false,
        },
        isLoading: false,
        error: null,
      });

      return { error: null };
    } catch (err: any) {
      const message = err?.message || 'An unexpected error occurred during sign in';
      set({ error: message, isLoading: false });
      return { error: new Error(message) };
    } finally {
      set({ isLoading: false });
    }
  },

  signUpWithPassword: async (email: string, password: string) => {
    set({ isLoading: true, error: null });

    if (!isSupabaseConfigured()) {
      const msg =
        'Supabase credentials missing. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env';
      set({ isLoading: false, error: msg });
      return { error: new Error(msg), user: null };
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });

      if (error) {
        if (error.message?.toLowerCase().includes('already registered')) {
          const signInRes = await get().signInWithPassword(email, password);
          return { error: signInRes.error, user: signInRes.error ? null : get().user };
        }
        set({ error: error.message, isLoading: false });
        return { error, user: null };
      }

      if (data.session && data.user) {
        await syncSessionToStorage(data.session);
        await ensureUserSeeded(data.user);
        set({
          status: 'authenticated',
          session: data.session,
          user: data.user,
          profile: {
            id: data.user.id,
            email: data.user.email,
            timezone: getDeviceTimezone(),
            ...data.user.user_metadata,
            isGuest: false,
          },
          isLoading: false,
          error: null,
        });
        return { error: null, user: data.user };
      }

      // Attempt immediate password login if email verification is disabled
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (!signInError && signInData.session && signInData.user) {
        await syncSessionToStorage(signInData.session);
        await ensureUserSeeded(signInData.user);
        set({
          status: 'authenticated',
          session: signInData.session,
          user: signInData.user,
          profile: {
            id: signInData.user.id,
            email: signInData.user.email,
            timezone: getDeviceTimezone(),
            ...signInData.user.user_metadata,
            isGuest: false,
          },
          isLoading: false,
          error: null,
        });
        return { error: null, user: signInData.user };
      }

      const needsConfirm = signInError?.message?.toLowerCase().includes('email not confirmed');
      const warnMsg = needsConfirm
        ? 'Account created! Please check your inbox and confirm your email address before signing in.'
        : signInError?.message || 'Account created. Please confirm your email to sign in.';

      set({ isLoading: false, error: null });
      return {
        error: new Error(warnMsg),
        user: data.user,
        needsEmailConfirmation: needsConfirm,
      };
    } catch (err: any) {
      const message = err?.message || 'An unexpected error occurred during sign up';
      set({ error: message, isLoading: false });
      return { error: new Error(message), user: null };
    } finally {
      set({ isLoading: false });
    }
  },

  resetPasswordForEmail: async (email: string) => {
    set({ isLoading: true, error: null });

    if (!isSupabaseConfigured()) {
      const msg =
        'Supabase credentials missing. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env';
      set({ isLoading: false, error: msg });
      return { error: new Error(msg) };
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getAuthRedirectUri(),
      });
      if (error) {
        set({ isLoading: false, error: error.message });
        return { error };
      }
      set({ isLoading: false, error: null });
      return { error: null };
    } catch (err: any) {
      const message = err?.message || 'Unable to send password reset email';
      set({ isLoading: false, error: message });
      return { error: new Error(message) };
    }
  },

  signInWithGoogle: async () => {
    set({ isLoading: true, isGoogleSignInInProgress: true, error: null });

    if (!isSupabaseConfigured()) {
      const msg =
        'Supabase credentials missing. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env';
      set({ isLoading: false, isGoogleSignInInProgress: false, error: msg });
      return { error: new Error(msg) };
    }

    try {
      const redirectUrl = getAuthRedirectUri();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
          scopes: 'https://www.googleapis.com/auth/calendar.readonly',
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error || !data?.url) {
        const msg = error?.message || 'Unable to start Google OAuth flow.';
        set({ error: msg, isLoading: false, isGoogleSignInInProgress: false });
        return { error: error || new Error(msg) };
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
      if (result.type === 'success' && result.url) {
        const handled = await handleAuthUrl(result.url, set, 'web_browser');
        if (handled) {
          set({ isLoading: false, isGoogleSignInInProgress: false });
          return { error: null };
        }
        const errMsg = get().error || 'Google authentication did not complete.';
        set({ isLoading: false, isGoogleSignInInProgress: false, error: errMsg });
        return { error: new Error(errMsg) };
      }

      // Check if deep link listener already completed real auth session concurrently
      const currentState = get();
      if (currentState.session?.user && !currentState.profile?.isGuest) {
        set({ isLoading: false, isGoogleSignInInProgress: false });
        return { error: null };
      }

      set({ isLoading: false, isGoogleSignInInProgress: false });
      return {
        error: new Error('Google sign-in was cancelled.'),
        cancelled: true,
      };
    } catch (err: any) {
      const message = err?.message || 'Google sign in failed';
      set({ error: message, isLoading: false, isGoogleSignInInProgress: false });
      return { error: new Error(message) };
    } finally {
      set({ isLoading: false, isGoogleSignInInProgress: false });
    }
  },

  signInAsGuest: async () => {
    set({ isLoading: true, error: null });
    try {
      await storage.set('isGuest', true);
      await storage.set(STORAGE_KEYS.userId, GUEST_USER.id);

      set({
        status: 'authenticated',
        session: null,
        user: GUEST_USER,
        profile: GUEST_PROFILE,
        isLoading: false,
        error: null,
      });
    } catch {
      set({ isLoading: false, error: 'Failed to continue as guest' });
    }
  },

  signOut: async () => {
    set({ isLoading: true, error: null });
    try {
      await Promise.all([
        storage.remove('isGuest'),
        storage.remove(STORAGE_KEYS.tasksAtom),
        storage.remove(STORAGE_KEYS.pendingTaskMutations),
        storage.remove(GUEST_CALENDAR_STORAGE_KEY),
        clearGoogleProviderTokens(),
      ]);

      if (isSupabaseConfigured()) {
        await supabase.auth.signOut();
      }
    } catch (err: any) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[Auth] Sign out warning:', err);
      }
    } finally {
      await syncSessionToStorage(null);
      set({
        status: 'authenticated',
        session: null,
        user: GUEST_USER,
        profile: GUEST_PROFILE,
        isLoading: false,
        error: null,
      });

      // Reset domain stores cleanly so account A's state never bleeds into account B
      try {
        const [{ useTaskStore }, { useCalendarStore }, { useEnergyStore }] = await Promise.all([
          import('./useTaskStore'),
          import('./useCalendarStore'),
          import('./useEnergyStore'),
        ]);
        useTaskStore.setState({ tasks: [] });
        useCalendarStore.setState({ events: [], allDayEvents: [], lastSyncTimestamp: null });
        await useEnergyStore.getState().fetchDailyBiometrics();
      } catch {}
    }
  },
}));
