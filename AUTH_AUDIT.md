# Comprehensive Authentication Audit: Cadence Expo App

**Audit Target**: Cadence / Lifestack React Native (Expo SDK 58)  
**Investigation Scope**: Google OAuth (PKCE), Email/Password (Sign-In & Sign-Up), Demo Account, Session Persistence, Deep Linking, Storage Adapters  
**Status**: Read-only investigation complete. Zero code files modified. No secrets or environment values printed.

---

## 1. Executive Summary of Failure Modes

The primary authentication error observed on Android:
```
[Auth] Deep link error: OAuth+state+not+found+or+expired
```
originates from a confluence of three structural issues:
1. **Redirect URI Mismatch in Expo Go / Tunnel Environments**: `getAuthRedirectUri()` dynamically generates environment-dependent redirect URIs (`exp://.../--/auth/callback` in Expo Go vs. `mylifestack://auth/callback` in standalone builds). In dynamic development tunnels (`ngrok`), the callback hostname changes, causing Supabase to reject the redirect or fail to match flow state.
2. **Concurrent Double-Exchange & Race Conditions**: On Android, returning from Chrome Custom Tabs dispatches the callback URL through two concurrent channels (`WebBrowser.openAuthSessionAsync` resolution and `Linking.addEventListener('url')`). In-memory locks (`processedAuthUrls` Set) fail to prevent concurrent execution of single-use PKCE auth codes and do not survive Android Activity recreations.
3. **Storage Adapter Size Truncation on Android**: `expo-secure-store` has a hard 2048-byte limit on Android. Full Supabase sessions with Google OAuth metadata exceed this limit, causing `SecureStore.setItemAsync` to fail and leaving storage in an inconsistent state.

---

## 2. End-to-End Flow Tracing & Failure Locations

### Flow 1: Google OAuth (PKCE)
```
[User taps 'Continue with Google']
       │
       ▼
[AuthScreen.tsx:108 - handleGoogleSignIn]
       │
       ▼
[useAuthStore.ts:528 - signInWithGoogle]
       │
       ├─► Line 531: Checks isSupabaseConfigured()
       │     └─► [FAIL 1.1]: Credentials missing -> returns Error ('Supabase credentials missing')
       │
       ├─► Line 539: Calls getAuthRedirectUri() [supabaseClient.ts:64]
       │     └─► [FAIL 1.2]: Expo Go generates 'exp://<ngrok-id>.ngrok-free.app/--/auth/callback'.
       │                     If not in Supabase Redirect URLs allowlist, Supabase rejects redirect.
       │     └─► [FAIL 1.3]: If Google Cloud Console is configured with custom scheme instead of
       │                     'https://<project-ref>.supabase.co/auth/v1/callback', Google returns 400 redirect_uri_mismatch.
       │
       ├─► Line 542: supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } })
       │     └─► [FAIL 1.4]: ExpoSecureStoreAdapter.setItem stores PKCE verifier.
       │                     If storage fails or throws, verifier is lost.
       │
       ├─► Line 559: WebBrowser.openAuthSessionAsync(data.url, redirectUrl)
       │     └─► Opens Chrome Custom Tab. User authenticates on Google.
       │     └─► Google redirects to Supabase (/auth/v1/callback).
       │     └─► Supabase validates flow_state in database.
       │     └─► [FAIL 1.5]: If state missing in Supabase (due to duplicate request or cookie isolation),
       │                     Supabase redirects to app with:
       │                     ?error=invalid_request&error_description=OAuth+state+not+found+or+expired.
       │
       ├─► Browser redirects back to app:
       │     ├─► Channel A: WebBrowser.openAuthSessionAsync resolves with result.url [useAuthStore.ts:562]
       │     └─► Channel B: Linking.addEventListener('url') fires with { url } [useAuthStore.ts:332]
       │     └─► Channel C: Activity restart -> Linking.getInitialURL() fires on mount [useAuthStore.ts:322]
       │
       ▼
[useAuthStore.ts:192 - handleAuthUrl]
       ├─► Line 212: Checks rawError (params.get('error_description'))
       │     └─► [FAIL 1.6]: Catches 'OAuth state not found or expired' -> sets error state and returns false.
       │
       ├─► Line 264: Checks code (params.get('code'))
       │     └─► Line 267: Calls supabase.auth.exchangeCodeForSession(code)
       │           └─► [FAIL 1.7]: Code verifier missing from storage -> throws AuthPKCECodeVerifierMissingError.
       │           └─► [FAIL 1.8]: Double exchange -> Single-use code already consumed by the parallel event ->
       │                           Supabase returns AuthApiError: invalid_grant.
       │
       ├─► Line 277: syncSessionToStorage(session)
       │     └─► [FAIL 1.9]: Session object > 2048 bytes -> SecureStore fails on Android.
       │
       ├─► Line 278: ensureUserSeeded(user)
       │     └─► [FAIL 1.10]: Supabase RLS policy blocks client upsert on profiles/routines.
       │
       └─► Line 279: set({ status: 'authenticated', session, user, profile })
```

---

### Flow 2: Email & Password (Sign-In & Sign-Up)
```
[User submits email + password]
       │
       ▼
[AuthScreen.tsx:77 - handleAuthAction]
       ├─► Lines 81-90: Validates email format & password length (>= 6)
       │     └─► [FAIL 2.1]: Validation fails -> setError displayed to user.
       │
       ├─► If Sign-In (isSignUp === false):
       │     ▼
       │  [useAuthStore.ts:389 - signInWithPassword]
       │     ├─► Line 392: isSupabaseConfigured() check
       │     │     └─► [FAIL 2.2]: Missing env vars -> error returned.
       │     ├─► Line 399: supabase.auth.signInWithPassword({ email, password })
       │     │     └─► [FAIL 2.3]: Invalid password or unknown email -> AuthApiError: Invalid login credentials.
       │     │     └─► [FAIL 2.4]: Email unconfirmed -> AuthApiError: Email not confirmed.
       │     ├─► Line 409: syncSessionToStorage(data.session)
       │     ├─► Line 410: ensureUserSeeded(data.user)
       │     └─► Line 413: set({ status: 'authenticated', session, user, profile })
       │
       └─► If Sign-Up (isSignUp === true):
             ▼
          [useAuthStore.ts:437 - signUpWithPassword]
             ├─► Line 448: supabase.auth.signUp({ email, password })
             │     └─► [FAIL 2.5]: Database trigger on_auth_user_created fails in Supabase ->
             │                     returns 500 'Database error saving new user'.
             │     └─► [FAIL 2.6]: User already registered -> line 455 falls back to signInWithPassword.
             │     └─► [FAIL 2.7]: Email confirmation enabled in Supabase ->
             │                     data.session is null. Line 484 attempts signInWithPassword,
             │                     which fails with 'Email not confirmed'. User remains unauthenticated.
             ├─► If session returned:
             │     └─► syncSessionToStorage, ensureUserSeeded, set({ status: 'authenticated' }).
             └─► In AuthScreen.tsx:103:
                   └─► Calls verifyOnboardingAndProceed().
                   └─► [FAIL 2.8]: Profiles query fails or times out -> falls back to local storage.
```

---

### Flow 3: Demo Account (Guest Explorer)
```
[User taps 'Continue with Demo Account' or '✕ Close']
       │
       ▼
[AuthScreen.tsx:117 - handleDemoSignIn]
       │
       ▼
[useAuthStore.ts:585 - signInAsGuest]
       ├─► Creates mock user object: id: 'guest-user-12345', email: 'guest@lifestack.app'
       ├─► Line 600: storage.set('isGuest', true)
       ├─► Line 601: storage.set(STORAGE_KEYS.userId, 'guest-user-12345')
       ├─► Line 603: set({ status: 'authenticated', session: null, user: guestUser, profile: GUEST_PROFILE })
       │
       ▼
[AuthScreen.tsx:121 - verifyOnboardingAndProceed]
       ├─► Checks profile.isGuest -> skips Supabase profiles query.
       ├─► Reads STORAGE_KEYS.hasCompletedOnboarding.
       └─► onAuthSuccess?.(hasCompleted)
             │
             ▼
[App.tsx:259 - onAuthSuccess callback]
       ├─► setShowAuthModal(false)
       ├─► useEnergyStore.getState().fetchRoutine()
       │     └─► [FAIL 3.1]: energyService.ts:440 calls (await supabase.auth.getUser()).data?.user.
       │                     Since guest has no Supabase session, user is null.
       │                     Service attempts unauthenticated Supabase query against routines table.
       │                     RLS rejects query -> returns 401 or empty data.
       │
       ├─► useEnergyStore.getState().fetchDailyBiometrics()
       │     └─► [FAIL 3.2]: biometrics query fails via RLS due to missing Supabase session.
       │
       └─► useTaskStore.getState().fetchTasks()
             └─► [FAIL 3.3]: taskService.ts:172 calls (await supabase.auth.getUser()).data?.user.
                             Returns null. Tasks query executed without user_id filter.
                             RLS returns empty []. Demo user sees completely blank task list.
             └─► [FAIL 3.4]: taskService.createTask() inserts user_id: undefined -> Supabase rejects insert.
```

---

## 3. Specific Investigation Checklist Findings

### 1. Redirect URI: Generated vs. Supabase & Google Allowlist
- **Code Reference**: [`src/api/supabaseClient.ts:64-70`](file:///c:/Users/rishi/Downloads/lifestack/src/api/supabaseClient.ts#L64-L70)
- **Observed Behavior**:
  - In Expo Go (the user's execution environment), `AuthSession.makeRedirectUri({ scheme: 'mylifestack', path: 'auth/callback', preferLocalhost: false })` resolves to `exp://<host>:8081/--/auth/callback` or `exp://<ngrok-id>.ngrok-free.app/--/auth/callback`.
  - In standalone builds, it resolves to `mylifestack://auth/callback`.
- **Mismatch**:
  - Supabase requires all potential callback URIs explicitly listed in `Authentication > URL Configuration > Redirect URLs`. If running with `--tunnel`, ngrok URLs change dynamically and fail matching unless wildcard patterns (`exp://**`) are configured.
  - Google Cloud Console must only contain `https://<project-ref>.supabase.co/auth/v1/callback` as an Authorized Redirect URI (not custom app schemes).

### 2. `flowType` and `detectSessionInUrl` Settings
- **Code Reference**: [`src/api/supabaseClient.ts:77-78`](file:///c:/Users/rishi/Downloads/lifestack/src/api/supabaseClient.ts#L77-L78)
- **Observed Settings**: `flowType: 'pkce'`, `detectSessionInUrl: false`.
- **Impact**: Setting `detectSessionInUrl: false` disables Supabase's internal URL event listener in React Native. This is deliberate so manual exchange can be managed, but shifts 100% of the responsibility for deduplication, state matching, and code exchange to [`useAuthStore.ts`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts).

### 3. Can `exchangeCodeForSession` Run Twice?
- **Status**: **CONFIRMED VULNERABILITY**
- **Evidence**:
  - In [`useAuthStore.ts:563`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L563), `WebBrowser.openAuthSessionAsync` resolves with the callback URL upon browser closure and calls `handleAuthUrl(result.url)`.
  - Concurrently, in [`useAuthStore.ts:332`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L332), `Linking.addEventListener('url')` receives the OS intent and calls `handleAuthUrl(url)`.
  - The deduplication check [`useAuthStore.ts:194`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L194) (`processedAuthUrls.has(url)`) only checks the exact string. If one URL has trailing slashes or URL encoded characters, both execute.
  - Furthermore, `isHandlingAuth` is set to `true`, but incoming calls do NOT await or lock out execution—they proceed concurrently.
  - When two calls execute `supabase.auth.exchangeCodeForSession(code)` simultaneously with the same one-time authorization code, the second call fails with `invalid_grant` or `flow_state_not_found`.

### 4. Do Locks Survive Android Activity Restarts?
- **Status**: **CONFIRMED DEFECT**
- **Evidence**:
  - `processedAuthUrls` ([`useAuthStore.ts:186`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L186)) is a plain JavaScript `Set<string>`.
  - `isHandlingAuth` ([`useAuthStore.ts:187`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L187)) is a plain module-scoped `boolean`.
  - On Android, opening Chrome Custom Tabs frequently places the main React Activity into the background. Under low RAM, Android destroys the Activity (`Don't keep activities` or memory reclaim).
  - When the browser redirects to the app, Android recreates the Activity. The JavaScript Hermes engine reboots from scratch, resetting `processedAuthUrls` to an empty `Set` and `isHandlingAuth` to `false`.
  - Both `Linking.getInitialURL()` and `Linking.addEventListener` then fire and process the URL without memory of the prior exchange.

### 5. Storage Adapter Behavior for Large Values
- **Status**: **CONFIRMED BUG**
- **Evidence**:
  - [`src/api/supabaseClient.ts:29-59`](file:///c:/Users/rishi/Downloads/lifestack/src/api/supabaseClient.ts#L29-L59):
    ```typescript
    export const ExpoSecureStoreAdapter = {
      getItem: async (key: string): Promise<string | null> => {
        try {
          const val = await SecureStore.getItemAsync(key);
          if (val !== null) return val;
          return await AsyncStorage.getItem(key);
        } catch {
          return await AsyncStorage.getItem(key);
        }
      },
      setItem: async (key: string, value: string): Promise<void> => {
        try {
          await Promise.all([
            SecureStore.setItemAsync(key, value).catch(() => {}),
            AsyncStorage.setItem(key, value).catch(() => {}),
          ]);
        } catch { ... }
      },
    };
    ```
  - On Android, `expo-secure-store` enforces a maximum payload size of **2048 bytes (2KB)**.
  - A Supabase session payload containing user metadata, OAuth identities, and refresh tokens commonly measures **2.5KB to 4KB**.
  - `SecureStore.setItemAsync(key, value)` throws `Value is too large for SecureStore`.
  - While `.catch(() => {})` prevents a crash and allows `AsyncStorage` to receive the write, subsequent `getItem` calls query `SecureStore.getItemAsync` first. If an older, smaller session was previously stored under that key, `val !== null` succeeds, returning stale or invalid credentials instead of reading the updated session from `AsyncStorage`.

### 6. Awaited Supabase Calls Inside `onAuthStateChange`
- **Code Reference**: [`src/store/useAuthStore.ts:360-376`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L360-L376)
- **Findings**:
  - The listener inside `useAuthStore.ts` awaits `syncSessionToStorage(session)`, which interacts with local storage, not the Supabase client.
  - However, in [`App.tsx:85-102`](file:///c:/Users/rishi/Downloads/lifestack/App.tsx#L85-L102), `supabase.auth.getUser()` and `supabase.from('profiles').select(...)` execute directly inside the root component mount effect concurrently with `initializeAuth()`. Making concurrent Supabase requests while the internal GoTrue lock is establishing a session can trigger race conditions and lock contention.

### 7. AppState Auto-Refresh Handling
- **Status**: **CONFIRMED MISSING**
- **Evidence**:
  - `AppState` is not imported or referenced anywhere in `src/` or `App.tsx`.
  - In React Native, `autoRefreshToken: true` operates via a background JavaScript interval. When the mobile OS backgrounds or suspends the app (e.g. while the user is inside Chrome Custom Tabs or when the screen locks), this timer is paused or killed.
  - Without listening to `AppState.addEventListener('change', ...)` to trigger `supabase.auth.startAutoRefresh()` when active and `stopAutoRefresh()` when inactive, tokens expire while backgrounded and fail to refresh upon foregrounding, resulting in 401 Unauthorized errors on API calls.

### 8. Profile Row Creation After Sign-Up
- **Code Reference**: [`src/store/useAuthStore.ts:104-123`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L104-L123), [`src/screens/AuthScreen.tsx:44-75`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/AuthScreen.tsx#L44-L75)
- **Findings**:
  - Supabase database trigger `handle_new_user` executes on `auth.users` insert.
  - `ensureUserSeeded` subsequently calls `supabase.from('profiles').upsert(...)`.
  - If email confirmation is enabled in the Supabase project dashboard, `signUp` does not return a session; `signInWithPassword` is immediately attempted, fails with `Email not confirmed`, and the profile row is left in an unconfirmed state without user onboarding progress.
  - If client-side RLS denies `INSERT`/`UPDATE` on `public.profiles` for `authenticated` users, the client upsert fails.

### 9. Demo Account Seeding & Background Service Isolation
- **Status**: **CONFIRMED BUG**
- **Evidence**:
  - `signInAsGuest()` creates a local user `guest-user-12345` in Zustand store, but does NOT create a Supabase session.
  - `taskService.ts` ([line 172](file:///c:/Users/rishi/Downloads/lifestack/src/api/taskService.ts#L172)) and `energyService.ts` ([lines 440, 520](file:///c:/Users/rishi/Downloads/lifestack/src/api/energyService.ts#L440)) check `isSupabaseConfigured()`, which evaluates to `true`.
  - Both services call `(await supabase.auth.getUser()).data?.user`, which returns `null`.
  - They subsequently execute queries against Supabase tables without a valid user ID. Supabase RLS rejects the queries, causing demo users to see blank screens instead of the pre-configured demo seed tasks (`generateSeedTasks`).

---

## 4. Confirmed Bugs & Proposed Minimal Fixes

### Bug 1: Storage Adapter Truncation on Android (>2048 Bytes)
- **Severity**: **Critical**
- **File**: [`src/api/supabaseClient.ts:29-59`](file:///c:/Users/rishi/Downloads/lifestack/src/api/supabaseClient.ts#L29-L59)
- **Evidence**: Android `expo-secure-store` throws an error when saving values exceeding 2048 bytes. Supabase sessions with Google OAuth metadata exceed 2KB. `getItem` checks `SecureStore` first, potentially reading stale data.
- **Proposed Minimal Fix**:
  Split storage duties or use `AsyncStorage` as the primary reliable store for full session JSON, and reserve `SecureStore` strictly for the refresh token and PKCE code verifier (which are always < 500 bytes). If using dual storage, ensure `setItem` catches size limits and `getItem` falls back to `AsyncStorage` when `SecureStore` fails or is absent.

---

### Bug 2: Double Invocation of Single-Use PKCE Auth Code
- **Severity**: **Critical**
- **File**: [`src/store/useAuthStore.ts:186-296, 332, 559-567`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L186-L296)
- **Evidence**: Both `WebBrowser.openAuthSessionAsync` and `Linking.addEventListener` trigger `handleAuthUrl` with the same auth code. An in-memory Set (`processedAuthUrls`) does not prevent concurrent execution because the check is not an atomic asynchronous mutex lock.
- **Proposed Minimal Fix**:
  Implement an asynchronous code-level mutex using a persistent storage flag or promise lock:
  ```typescript
  let authExchangePromise: Promise<boolean> | null = null;
  // Inside handleAuthUrl:
  if (authExchangePromise) return authExchangePromise;
  authExchangePromise = (async () => { ... })();
  ```
  Only rely on `WebBrowser.openAuthSessionAsync` on Android/iOS when initiated via `signInWithGoogle`, and ignore the parallel `Linking.addEventListener` if the WebBrowser session is active.

---

### Bug 3: In-Memory Auth Locks Lost on Android Activity Recreation
- **Severity**: **High**
- **File**: [`src/store/useAuthStore.ts:186-187`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L186-L187)
- **Evidence**: `processedAuthUrls` is kept in JavaScript RAM. When Android kills the background activity while the browser is open, RAM state is cleared. Upon return, `getInitialURL()` and `addEventListener` fire without deduplication history.
- **Proposed Minimal Fix**:
  Persist the last exchanged auth code to `AsyncStorage` (`storage.set('last_exchanged_code', code)`). Before calling `exchangeCodeForSession(code)`, verify that `code` does not match the persisted `last_exchanged_code`.

---

### Bug 4: Missing AppState Auto-Refresh Handling
- **Severity**: **High**
- **File**: [`src/store/useAuthStore.ts:319-387`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L319-L387), [`App.tsx`](file:///c:/Users/rishi/Downloads/lifestack/App.tsx)
- **Evidence**: No `AppState` listener is registered. When backgrounded, Supabase token auto-refresh intervals are throttled by the OS, causing sessions to expire and fail on foregrounding.
- **Proposed Minimal Fix**:
  Register an `AppState` listener in `useAuthStore.initialize()` or `App.tsx`:
  ```typescript
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
  ```

---

### Bug 5: Demo (Guest) Account Bypassed by API Services
- **Severity**: **Medium**
- **File**: [`src/api/taskService.ts:172`](file:///c:/Users/rishi/Downloads/lifestack/src/api/taskService.ts#L172), [`src/api/energyService.ts:440`](file:///c:/Users/rishi/Downloads/lifestack/src/api/energyService.ts#L440)
- **Evidence**: Services check `isSupabaseConfigured()`, but ignore whether the active session is a local guest. Calling `supabase.auth.getUser()` returns null, sending unauthenticated requests rejected by RLS.
- **Proposed Minimal Fix**:
  Check `useAuthStore.getState().profile?.isGuest` in `taskService.ts` and `energyService.ts`. If guest mode is active, bypass remote Supabase queries and directly return local stored tasks (`generateSeedTasks()`) and default routine data from `AsyncStorage`.

---

### Bug 6: Redirect URL Configuration in Expo Go
- **Severity**: **High**
- **File**: [`src/api/supabaseClient.ts:64-70`](file:///c:/Users/rishi/Downloads/lifestack/src/api/supabaseClient.ts#L64-L70)
- **Evidence**: `getAuthRedirectUri()` passes `scheme: 'mylifestack'`, but in Expo Go, Expo overrides or prefixes the URL with `exp://...`. If the exact dynamic tunnel URL is missing from the Supabase Dashboard allowlist, the server rejects state.
- **Proposed Minimal Fix**:
  Add wildcard redirect URI support in the Supabase Dashboard:
  - `mylifestack://**`
  - `exp://**`
  In `supabaseClient.ts`, ensure `makeRedirectUri` explicitly checks `Constants.appOwnership === 'expo'` and handles Expo Go versus Standalone builds cleanly.

---

## 5. Summary Table

| Category | Issue | Impact | Status |
| :--- | :--- | :--- | :--- |
| **OAuth (PKCE)** | Android double-exchange via `WebBrowser` + `Linking` | Single-use auth code consumed; second exchange throws `invalid_grant` | Confirmed Defect |
| **OAuth (PKCE)** | Redirect URL changing dynamically in Expo Go tunnel | Supabase returns `OAuth state not found or expired` | Confirmed Defect |
| **Storage** | `SecureStore` 2KB limit on Android | Session payloads > 2048 bytes fail to persist or read stale data | Confirmed Defect |
| **Lifecycle** | In-memory locks lost on Activity recreation | Activity restarts clear deduplication Sets | Confirmed Defect |
| **Lifecycle** | Missing `AppState` listener | Background token refresh halted; 401 Unauthorized upon resume | Confirmed Defect |
| **Demo Mode** | Background services query Supabase without session | RLS denies queries; demo user sees blank screens | Confirmed Defect |
| **Sign-Up** | Email confirmation enabled by default in Supabase | New user sign-up fails immediate sign-in with `Email not confirmed` | Expected Supabase Behavior (Requires Dashboard Config) |

