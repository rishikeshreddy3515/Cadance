# Comprehensive Architectural & Security Audit: Cadence Mobile App

**Target Application**: Cadence (repo package: `lifestack`)  
**Stack**: React Native 0.88 / Expo SDK 58 / TypeScript / Zustand / Supabase / Shopify Skia / Reanimated / Gemini 2.5 Flash  
**Audit Scope**: Phase 0 — Read-Only Architecture, Security, Data Integrity, and Biometrics Audit  
**Date**: November 2026  
**Auditor**: Staff Mobile Engineer & Security-Minded Architect  

---

## 1. Gemini API Key & Model Configuration

### Findings & Evidence
- **API Key Inlined in Client Bundle**:
  - In [`src/services/aiScheduler.ts:114`](file:///c:/Users/rishi/Downloads/lifestack/src/services/aiScheduler.ts#L114):
    ```typescript
    const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
    ```
  - Also documented in [`.env.example:3`](file:///c:/Users/rishi/Downloads/lifestack/.env.example#L3):
    ```env
    EXPO_PUBLIC_GEMINI_API_KEY=your-gemini-api-key
    ```
  - **Security Impact**: Variables prefixed with `EXPO_PUBLIC_` are statically replaced and inlined into the client JavaScript bundle during Metro compilation. Any user or attacker decompiling the APK or inspecting runtime memory can extract the full Gemini API key.
- **API Key Leaked in Network URL Query String**:
  - In [`src/services/aiScheduler.ts:119`](file:///c:/Users/rishi/Downloads/lifestack/src/services/aiScheduler.ts#L119):
    ```typescript
    const url = `${GEMINI_ENDPOINT}?key=${apiKey.trim()}`;
    ```
  - The secret API key is transmitted directly from the client device as an unencrypted URL query parameter, making it visible in device proxy logs, middlebox caches, and network telemetry.
- **Hardcoded Model ID**:
  - In [`src/services/aiScheduler.ts:75-76`](file:///c:/Users/rishi/Downloads/lifestack/src/services/aiScheduler.ts#L75-L76):
    ```typescript
    const GEMINI_ENDPOINT =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    ```
  - Hardcoded model ID: **`gemini-2.5-flash`**.
  - UI references to the model:
    - [`src/components/CadenceAISheet.tsx:173`](file:///c:/Users/rishi/Downloads/lifestack/src/components/CadenceAISheet.tsx#L173): `Cadence AI (Gemini 2.5)`
    - [`src/screens/NewTaskScreen.tsx:403`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/NewTaskScreen.tsx#L403): `"Consulting Gemini chronobiology engine..."`
    - [`src/screens/ReplanScreen.tsx:188`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/ReplanScreen.tsx#L188): `"Cadence AI is chronobiologically optimizing your schedule with Gemini..."`
  - There is zero server-side mediation, zero rate limiting per user, and no model fallback if Google deprecates or changes the endpoint version.

---

## 2. Health Connect & Biometric Simulation

### Findings & Evidence
- **Integration Status: Completely Simulated / Dummy Wrapper**:
  - [`package.json:5-28`](file:///c:/Users/rishi/Downloads/lifestack/package.json#L5-L28): `react-native-health-connect` is **NOT present** in `dependencies`.
  - [`src/services/healthConnect.ts:7-13`](file:///c:/Users/rishi/Downloads/lifestack/src/services/healthConnect.ts#L7-L13):
    ```typescript
    let nativeHealthConnect: any = null;
    try {
      nativeHealthConnect = require('react-native-health-connect');
    } catch {
      nativeHealthConnect = null;
    }
    ```
    Because the package is not installed, this `require()` fails on every launch and sets `nativeHealthConnect = null`.
  - [`app.json:25-29`](file:///c:/Users/rishi/Downloads/lifestack/app.json#L25-L29):
    ```json
    "plugins": [
      "expo-web-browser",
      "expo-font",
      "expo-secure-store"
    ]
    ```
    There is no Health Connect config plugin, no Android permissions (`android.permission.health.READ_SLEEP`, `READ_HEART_RATE`, etc.), and no Health Connect package intent filters declared.
  - As a result, [`isHealthConnectAvailable()`](file:///c:/Users/rishi/Downloads/lifestack/src/services/healthConnect.ts#L15) unconditionally returns `false`.
- **Where Baseline Numbers Enter the UI**:
  - [`src/services/healthConnect.ts:24-31`](file:///c:/Users/rishi/Downloads/lifestack/src/services/healthConnect.ts#L24-L31):
    ```typescript
    export const FALLBACK_BIOMETRICS: DailyBiometrics = {
      date: new Date().toISOString().split('T')[0],
      sleepHours: 7.2,
      sleepHoursText: '7h 12',
      hrvMs: 64,
      restingHrBpm: 64,
      readinessScore: 82,
    };
    ```
  - [`src/api/energyService.ts:31-38`](file:///c:/Users/rishi/Downloads/lifestack/src/api/energyService.ts#L31-L38):
    ```typescript
    export const DEFAULT_BIOMETRICS: DailyBiometrics = {
      sleepHours: 7.2,
      hrvMs: 64,
      restingHrBpm: 64,
      readinessScore: 82,
    };
    ```
  - [`src/screens/EnergyStatusScreen.tsx:53-59`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/EnergyStatusScreen.tsx#L53-L59):
    ```typescript
    const sleepHours = dailyBiometrics?.sleepHours || 7.2;
    const hrvValue = dailyBiometrics?.hrvMs || 64;
    const restingHrValue = dailyBiometrics?.restingHrBpm || 64;
    const readinessValue = dailyBiometrics?.readinessScore || 82;
    ```
  - [`src/screens/CircadianRhythmScreen.tsx:67`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/CircadianRhythmScreen.tsx#L67):
    `const displayScore = dailyBiometrics?.readinessScore || scoreInfo.score || 86;`
  - [`src/screens/TodayScreen.tsx:73`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/TodayScreen.tsx#L73):
    `const readiness = dailyBiometrics?.readinessScore ?? 82;`
  - [`src/screens/OnboardingScreen.tsx:201`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/OnboardingScreen.tsx#L201):
    `readiness_score: 82`
  - [`src/store/useAuthStore.ts:167-171`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L167-L171):
    Seeds synthetic numbers `sleep_hours: 7.2, hrv_ms: 64, resting_hr_bpm: 64, readiness_score: 82` directly into the Supabase `biometrics_daily_metrics` table!
- **Can a Production Build Show Them?**:
  - **YES, unconditionally.** There is no check for `__DEV__` or demo mode before rendering or storing these numbers. Every real user in production sees identical numbers (7.2h, 64ms, 82 readiness) masquerading as real biometric telemetry.

---

## 3. Google OAuth Tokens & Refresh Token Storage

### Findings & Evidence
- **How Google OAuth is Initiated**:
  - In [`src/store/useAuthStore.ts:639`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L639):
    ```typescript
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
        skipBrowserRedirect: true,
      },
    });
    ```
  - **Notice**: It does **NOT** specify `queryParams: { access_type: 'offline', prompt: 'consent' }`.
  - As a result, Google only returns an ephemeral access token (`provider_token`) that expires in 1 hour. Google does **NOT** issue a Google refresh token.
- **How Tokens Are Stored & Read**:
  - Upon exchanging the auth code, Supabase returns:
    - `session.access_token`: Supabase JWT.
    - `session.refresh_token`: Supabase refresh token.
    - `(session as any).provider_token`: Google OAuth access token.
  - In [`src/store/useAuthStore.ts:62-75`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L62-L75):
    - `storage.set(STORAGE_KEYS.userToken, session.access_token)`
    - `storage.set(STORAGE_KEYS.refreshToken, session.refresh_token)`
  - In [`src/utils/storageAdapter.ts:70-130`](file:///c:/Users/rishi/Downloads/lifestack/src/utils/storageAdapter.ts#L70-L130):
    - The Supabase session is encrypted with AES-256 and stored in `AsyncStorage`.
    - The Supabase refresh token is mirrored to `SecureStore` under `${key}__refresh_token`.
- **Can the Client Read Refresh Tokens?**:
  - **Supabase Refresh Token**: **YES**. Plaintext access is directly accessible in JavaScript via `useAuthStore.getState().session?.refresh_token` and `storage.get('refreshToken')`.
  - **Google Refresh Token**: **NO (Missing completely)**. Because offline access was not requested, no Google refresh token exists.
- **Client-Side Google Calendar API Direct Call**:
  - In [`src/services/syncService.ts:61`](file:///c:/Users/rishi/Downloads/lifestack/src/services/syncService.ts#L61):
    ```typescript
    const providerToken = (authState.session as any)?.provider_token;
    ```
  - Passed to [`src/services/googleCalendar.ts:37-51`](file:///c:/Users/rishi/Downloads/lifestack/src/services/googleCalendar.ts#L37-L51), which directly calls:
    ```typescript
    fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?...', {
      headers: { Authorization: `Bearer ${providerToken}` }
    })
    ```
  - After 60 minutes, `provider_token` expires. Because there is no refresh mechanism, Google Calendar sync permanently fails until the user performs a full sign-out and sign-in.

---

## 4. Demo Account Mechanism & Database Mutation

### Findings & Evidence
- **How the Demo Account Works**:
  - In [`src/store/useAuthStore.ts:686-724`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L686-L724):
    ```typescript
    signInAsGuest: async () => {
      const guestUser: User = {
        id: 'guest-user-12345',
        app_metadata: { provider: 'guest' },
        user_metadata: { fullName: 'Guest Explorer', isGuest: true },
        email: 'guest@lifestack.app',
      } as User;
      await storage.set('isGuest', true);
      await storage.set(STORAGE_KEYS.userId, guestUser.id);
      set({ status: 'authenticated', session: null, user: guestUser, profile: ... });
    }
    ```
  - The guest user is purely a client-side mock object. `session` is `null`.
- **Does it Write to the Real Database?**:
  - **YES, the client actively attempts to write demo data to the real Supabase database**:
    1. **Tasks**: In [`src/api/taskService.ts:238, 298-312`](file:///c:/Users/rishi/Downloads/lifestack/src/api/taskService.ts#L238):
       ```typescript
       const finalUserId = user_id || 'guest-user-12345';
       await supabase.from('tasks').insert([{
         id: newTask.id,
         user_id: finalUserId, // 'guest-user-12345'
         title: newTask.title,
         ...
       }]);
       ```
    2. **Routines**: In [`src/api/energyService.ts:521-549`](file:///c:/Users/rishi/Downloads/lifestack/src/api/energyService.ts#L521-L549):
       `saveRoutine` executes `supabase.from('routines').upsert(...)` using `targetUserId = 'guest-user-12345'`.
    3. **User Seeding**: In [`src/store/useAuthStore.ts:104-185`](file:///c:/Users/rishi/Downloads/lifestack/src/store/useAuthStore.ts#L104-L185):
       `ensureUserSeeded` attempts to upsert `profiles`, `routines`, and `biometrics_daily_metrics` for `guest-user-12345`.
  - **Consequences**:
    - If Supabase RLS is active: The unauthenticated calls fail with 401/403. `taskService.ts:316` catches the error and pushes mutations into `pendingTaskMutations` in `AsyncStorage`, building an un-drainable queue.
    - If Supabase RLS is misconfigured/permissive: Demo user actions pollute the production tables with shared `guest-user-12345` rows, allowing multiple demo users on different devices to overwrite each other's schedules.
    - Fetching Tasks: In [`src/api/taskService.ts:172-176`](file:///c:/Users/rishi/Downloads/lifestack/src/api/taskService.ts#L172-L176):
      ```typescript
      const user = (await supabase.auth.getUser()).data?.user;
      let query = supabase.from('tasks').select('*');
      if (user?.id) query = query.eq('user_id', user.id);
      ```
      For guest users, `user` is null, so `query` executes `supabase.from('tasks').select('*')` **WITHOUT any `user_id` filter**, attempting to query all tasks in the database.

---

## 5. Circadian Curve Drawing vs. Scheduling Logic

### Findings & Evidence
- **Status: Completely Separate, Inconsistent, and Unsynchronized**:
- **1. Skia Curve Drawing Math**:
  - File: [`src/components/energy/CircadianWave.tsx:101-168`](file:///c:/Users/rishi/Downloads/lifestack/src/components/energy/CircadianWave.tsx#L101-L168)
  - Morning Peak window: `wakeH + 2.0` to `wakeH + 4.5`
  - Afternoon Slump window: `wakeH + 6.5` to `wakeH + 9.0`
  - Wave anchors: Crest at `wakeH + 3.0` (Y=32), Dip at `wakeH + 7.5` (Y=axisY - 20), Second wind at `sleepH - 4.5` (Y=48)
  - Uses hardcoded cubic Bézier control points (`cp1a`, `cp1b`, `cp2a`, `cp2b`, `cp3a`, `cp3b`, `cp4a`, `cp4b`) to draw SVG paths.
  - Does **NOT** evaluate or export a mathematical energy function $E(t)$.
- **2. Energy Service Phase Calculator**:
  - File: [`src/api/energyService.ts:104-140`](file:///c:/Users/rishi/Downloads/lifestack/src/api/energyService.ts#L104-L140)
  - Morning Peak window: `wakeH + 2.5` to `wakeH + 5.5` (**contradicts `CircadianWave.tsx` by +0.5h to +1.0h**)
  - Afternoon Dip window: `wakeH + 6.5` to `wakeH + 8.5` (**contradicts `CircadianWave.tsx` by -0.5h**)
  - Afternoon Peak window: `wakeH + 9.5` to `wakeH + 12.0`
- **3. Local Fallback Scheduler**:
  - File: [`src/services/aiScheduler.ts:169-254`](file:///c:/Users/rishi/Downloads/lifestack/src/services/aiScheduler.ts#L169-L254)
  - Reads `calculateCircadianPhases(routine)` and hardcodes placement: `deep_work` at `wakeH + 2.5`, `administration` at `wakeH + 6.5`.
- **4. Remote LLM Scheduler**:
  - File: [`src/services/aiScheduler.ts:78-88`](file:///c:/Users/rishi/Downloads/lifestack/src/services/aiScheduler.ts#L78-L88)
  - Uses static prompt examples ("morning peak 08:30-11:00", "post-lunch slump 13:00-15:30") completely disconnected from user wake time and the Skia canvas.
- **5. Secondary Widget Drawing**:
  - File: [`src/components/energy/EnergyCurveWidget.tsx:32-35`](file:///c:/Users/rishi/Downloads/lifestack/src/components/energy/EnergyCurveWidget.tsx#L32-L35)
  - Uses a hardcoded normalized array: `[0.2, 0.4, 0.85, 0.9, 0.6, 0.45, 0.7, 0.5, 0.2]`.
- **Conclusion**: There is no unified `energy(t, profile)` function. The UI renders a visual curve that represents neither the actual schedule nor the engine's internal phase boundaries.

---

## 6. Timezones, DST, and Column Types

### Findings & Evidence
- **Timezone and DST Handling: Non-Existent**:
  - The application performs all time math by splitting time strings on `:` into decimal hours:
    ```typescript
    const parts = timeStr.split(':').map(Number);
    return (parts[0] || 0) + (parts[1] || 0) / 60;
    ```
    (See [`CircadianWave.tsx:23`](file:///c:/Users/rishi/Downloads/lifestack/src/components/energy/CircadianWave.tsx#L23), [`energyService.ts:46`](file:///c:/Users/rishi/Downloads/lifestack/src/api/energyService.ts#L46)).
  - [`src/types/database.ts:7-16`](file:///c:/Users/rishi/Downloads/lifestack/src/types/database.ts#L7-L16): The `profiles` schema has **no `timezone` column** (no IANA identifier such as `'America/New_York'` or `'Asia/Kolkata'`).
  - Tasks construct naive datetime strings:
    `const candidateStart = `${selectedDate}T${bestSlot.suggested_start_time}:00`;`
    ([`src/screens/NewTaskScreen.tsx:327`](file:///c:/Users/rishi/Downloads/lifestack/src/screens/NewTaskScreen.tsx#L327)).
  - Google Calendar events supply ISO strings with UTC offsets (`2026-11-04T13:30:00.000Z`). Comparing naive local strings with UTC strings causes scheduling collisions and wrong slot assignments across timezones and during Daylight Saving Time shifts.
- **Database Column Types (Derived from `src/types/database.ts`)**:
  - `routines.wake_time`, `peak_start`, `peak_end`, `slump_start`, `slump_end`, `caffeine_cutoff`, `wind_down_time`: Stored as naive strings (Postgres `time without time zone`).
  - `tasks.scheduled_start`, `tasks.scheduled_end`: Stored as naive ISO strings (Postgres `timestamp without time zone`).
  - `biometrics_daily_metrics.date`: Stored as date string `YYYY-MM-DD` (Postgres `date`).
  - `profiles.created_at`, `tasks.created_at`: Stored as `new Date().toISOString()` (Postgres `timestamptz`).

---

## 7. Quality, CI, Crash Reporting & Error Boundaries

### Findings & Evidence
- **Automated Tests**:
  - Prior to auth audit: **Zero tests**.
  - Current status: Only the 2 unit test suites added for auth P0 ([`src/__tests__/authLock.test.ts`](file:///c:/Users/rishi/Downloads/lifestack/src/__tests__/authLock.test.ts) and [`src/__tests__/storageAdapter.test.ts`](file:///c:/Users/rishi/Downloads/lifestack/src/__tests__/storageAdapter.test.ts), 12 tests total).
  - No Jest or Vitest test harness installed in `package.json`.
  - Zero tests for `aiScheduler.ts`, `energyService.ts`, `taskService.ts`, or any React components.
- **Continuous Integration (CI)**:
  - **None**. The `.github` directory does not exist. No GitHub Actions, GitLab CI, or automated lint/test workflows on pull requests or commits.
- **Crash Reporting & Telemetry**:
  - **None**. Sentry, Bugsnag, Datadog, and Firebase Crashlytics are absent from `package.json`. Unhandled runtime errors are lost in production.
- **Error Boundaries**:
  - **None**. [`App.tsx`](file:///c:/Users/rishi/Downloads/lifestack/App.tsx) has no `<ErrorBoundary>` wrapper. Any render exception in Skia canvas, Reanimated worklets, or modal state triggers an immediate fatal redbox/crash.

---

## 8. Supabase Schema, RLS Policies & Indexes

### Tables Referenced in Codebase
1. `profiles`: Referenced in `App.tsx:89`, `AuthScreen.tsx:52`, `OnboardingScreen.tsx:181`, `useAuthStore.ts:113`.
2. `routines`: Referenced in `energyService.ts:302, 443, 546`, `OnboardingScreen.tsx:158`, `useAuthStore.ts:130, 136`.
3. `tasks`: Referenced in `taskService.ts:173, 298, 371, 392, 509, 511, 513`.
4. `calendar_events`: Referenced in `calendarService.ts:139, 189, 264`, `googleCalendar.ts:157`.
5. `biometrics_daily_metrics`: Referenced in `energyService.ts:388`, `OnboardingScreen.tsx:194`, `healthConnect.ts:174`, `useAuthStore.ts:158, 165`.
6. `energy_trends`: Referenced in `energyService.ts:345` (read-only query; orphaned, never populated).
7. `task_projects`: Referenced in `taskService.ts:429` (queried without `user_id` filter).
8. `task_labels`: Referenced in `taskService.ts:449` (queried without `user_id` filter).
9. `user_integrations`: Defined in [`src/types/database.ts:81`](file:///c:/Users/rishi/Downloads/lifestack/src/types/database.ts#L81) but never queried.
10. `ai_replan_logs`: Defined in [`src/types/database.ts:94`](file:///c:/Users/rishi/Downloads/lifestack/src/types/database.ts#L94) but never queried.

### Deficiencies in Schema, Policies & Indexes
- **Missing Migration Files**: No SQL migrations exist in `supabase/migrations/` for the app.
- **Missing RLS Policies**:
  - `task_projects` & `task_labels`: Queries do not filter by `user_id`. Without strict RLS, projects and labels leak across all tenants.
  - `tasks`: Unauthenticated queries in demo mode select from `tasks` without a `user_id` constraint.
- **Missing Database Indexes**:
  - `tasks(user_id, scheduled_start)`: Critical for agenda fetching and overlap checks.
  - `tasks(user_id, is_completed, created_at DESC)`: Required for backlog query.
  - `routines(user_id)`: Required for fast routine lookup and `onConflict: 'user_id'`.
  - `biometrics_daily_metrics(user_id, date)`: Required for `onConflict: 'user_id,date'`.
  - `calendar_events(user_id, start_time)`: Required for day-view range queries.
- **Missing Schema Columns**:
  - `profiles.timezone`: Missing IANA timezone string.
  - `tasks.due_at`: Missing timestamptz for task deadlines.
  - `tasks.completed_at`: Missing timestamptz.
  - `tasks.actual_minutes`: Missing duration tracking.
  - `tasks.source`: Missing provenance (`'manual' | 'ai' | 'google_tasks'`).
- **Missing Tables for Architecture Roadmap**:
  - `ai_rate_limits`: Required for Phase 1 Edge Function rate limiting.
  - `energy_checkins`: Required for Phase 3/5 learning loop.
  - `task_feedback`: Required for Phase 3/5 scheduler feedback.
  - `scheduler_runs`: Required for Phase 3 auditability.

---

## 9. Prioritised Risk Matrix

| Risk Level | Issue | Impact | File Location | Remediation Phase |
| :--- | :--- | :--- | :--- | :--- |
| **CRITICAL (P0)** | Gemini API key bundled into client bundle | Key exfiltration by any client; quota theft and financial liability | `src/services/aiScheduler.ts:114` | **Phase 1** |
| **CRITICAL (P0)** | Gemini API key exposed in plain HTTP query string | Key intercepted in transit via proxies, logs, and telemetry | `src/services/aiScheduler.ts:119` | **Phase 1** |
| **HIGH (P1)** | Fake Health Connect integration / Synthetic biometrics in production | Deceptive medical/fitness telemetry (7.2h, 64ms, 82) written to production database | `src/services/healthConnect.ts:24`, `src/api/energyService.ts:31` | **Phase 4** |
| **HIGH (P1)** | Unauthenticated Demo mode writing to real Supabase tables | Cross-tenant data pollution under shared `guest-user-12345` ID | `src/api/taskService.ts:238`, `src/api/energyService.ts:521` | **Phase 6** |
| **HIGH (P1)** | Unbound client-side LLM schedule generation | Unpredictable, non-deterministic task placement with hallucinations | `src/services/aiScheduler.ts:78` | **Phase 2** |
| **HIGH (P1)** | Inconsistent math between Skia curve drawing and scheduling phases | Energy curve does not match scheduled slots; user sees misaligned tasks | `CircadianWave.tsx` vs `energyService.ts` | **Phase 2** |
| **MEDIUM (P2)** | Naive string datetimes with zero timezone or DST handling | Calendar collisions, slot shifts, and corrupted schedules on travel/DST | `src/types/database.ts`, `NewTaskScreen.tsx` | **Phase 3** |
| **MEDIUM (P2)** | Missing Google OAuth refresh token / 1-hour expiration failure | Google Calendar sync fails permanently after 60 minutes | `src/services/syncService.ts:61`, `useAuthStore.ts` | **Phase 7** |
| **MEDIUM (P2)** | Zero React Error Boundary at root | Fatal white-screen crashes on uncaught Skia/Reanimated errors | `App.tsx` | **Phase 6** |
| **LOW (P3)** | Missing database indexes on `tasks` and `routines` | Slow sequential scans as task volume grows | Supabase schema | **Phase 3** |
| **LOW (P3)** | Absence of CI pipeline and comprehensive unit test suite | Regressions introduced without automated verification | Root repository | **Phase 6** |

---

## 10. Audit Sign-off

Phase 0 read-only audit is complete. Zero code files were modified. All findings are backed by verified source citations. Ready for Phase 1 upon user review and approval.
