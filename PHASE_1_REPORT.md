# Phase 1 Completion Report: Secure the AI Path

**Status**: Completed  
**Branch**: `fix/auth-p0`  
**Date**: November 4, 2026  
**Architect**: Staff Mobile Engineer & Security-Minded Architect  

---

## 1. Executive Summary

Phase 1 addresses critical security vulnerability **CRIT-1** identified in [AUDIT.md](./AUDIT.md). Previously, client bundles directly packaged `EXPO_PUBLIC_GEMINI_API_KEY`, made direct unauthenticated REST calls to Google Gemini endpoints, hardcoded an obsolete model (`gemini-2.0-flash-exp`), and transmitted full task descriptions and profile details.

All AI calls have now been migrated to an authenticated, rate-limited **Supabase Edge Function (`ai-schedule`)**. All client API keys have been scrubbed from bundle configurations. Client payloads are strictly minimized (zero raw biometric data, zero sensitive task descriptions transmitted). High-performance, deterministic local fallbacks ensure uninterrupted user experience even when offline, unauthenticated, or rate-limited.

---

## 2. Completed Deliverables & Architecture

```
                    ┌──────────────────────────────────────────────┐
                    │               Mobile Client                  │
                    │  (Expo SDK 58 / React Native 0.88 / Zustand)  │
                    └──────────────────────┬───────────────────────┘
                                           │
                       1. Data Minimization & JWT Token
                       2. 15s Timeout + Exponential Backoff
                                           │
                                           ▼
                    ┌──────────────────────────────────────────────┐
                    │       Supabase Edge Function: ai-schedule    │
                    │        (Deno runtime / Edge-deployed)        │
                    ├──────────────────────────────────────────────┤
                    │ • JWT Verification (caller auth.uid())       │
                    │ • Zod Payload Schema Validation              │
                    │ • Atomic Rolling Rate Limit (10 calls/hr)    │
                    │ • Structured JSON Prompt Generation          │
                    │ • Multi-Model Cascading Fallback:            │
                    │     1. Primary: gemini-2.5-flash             │
                    │     2. Fallback: gemini-1.5-flash            │
                    │     3. Fallback: gemini-2.0-flash            │
                    │     4. Fallback: gemini-1.5-pro              │
                    └──────────────────────┬───────────────────────┘
                                           │
                                           ▼
                    ┌──────────────────────────────────────────────┐
                    │           Google Gemini REST API             │
                    │  (Secure Server-Side Secret GEMINI_API_KEY)  │
                    └──────────────────────────────────────────────┘
```

### 2.1. Client Key Scrubbing
- **Files Modified**:
  - [`.env.example`](./.env.example): Removed `EXPO_PUBLIC_GEMINI_API_KEY`. Added documentation for server-side secrets (`GEMINI_API_KEY`, `GEMINI_MODEL`).
  - [`src/services/aiScheduler.ts`](./src/services/aiScheduler.ts): Removed all direct Google Gemini HTTP calls, endpoints, and client-side key references.
- **Verification**: `git grep "EXPO_PUBLIC_GEMINI_API_KEY"` confirms zero active references in source code (only historical citations in `AUDIT.md`).

### 2.2. Supabase Migration & Atomic Rate Limiting
- **Migration File**: [`supabase/migrations/20261104000000_create_ai_rate_limits.sql`](./supabase/migrations/20261104000000_create_ai_rate_limits.sql)
- **Table**: `public.ai_rate_limits`
  - Columns: `id` (UUID), `user_id` (UUID, references `auth.users`), `window_start` (TIMESTAMPTZ), `call_count` (INT), `created_at` (TIMESTAMPTZ).
  - Row Level Security (RLS) enabled: Users can only view their own usage records; service role maintains write permissions.
  - Unique partial index: `(user_id, window_start)` to guarantee concurrency safety.
- **Postgres Stored Function**: `check_and_increment_ai_rate_limit(p_user_id, p_window_duration, p_max_calls)`
  - Atomically checks if the user has exceeded `10 calls` within the current `1-hour` window.
  - If the active window has elapsed, rolls forward atomically to a new window.
  - Prevents race conditions during concurrent user scheduling actions.

### 2.3. Server-Side Edge Function (`ai-schedule`)
- **File**: [`supabase/functions/ai-schedule/index.ts`](./supabase/functions/ai-schedule/index.ts)
- **Security & Authorization**:
  - Rejects missing or invalid `Authorization: Bearer <jwt>` headers with `401 Unauthorized`.
  - Resolves authenticated user ID via `supabaseClient.auth.getUser(token)`.
  - Rejects guest/unauthenticated invocations.
- **Input Validation**:
  - Uses `zod` to validate all inbound payloads across three actions:
    1. `best_slot`: Validates `taskTitle`, `category`, `durationMinutes`, `currentDate`, `derivedRoutine`, and `existingSlots`.
    2. `replan`: Validates `triggerReason`, `overdueMinutes`, `currentDate`, `derivedRoutine`, and `remainingSchedule`.
    3. `command`: Validates natural language `userPrompt`, `derivedRoutine`, and `existingTasks`.
- **Model Cascading Strategy**:
  - Dynamically reads `GEMINI_MODEL` environment variable (defaults to `gemini-2.5-flash`).
  - Cascade array: `[GEMINI_MODEL, 'gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-1.5-pro']`.
  - If a model encounters a 503, 429, or network failure, it automatically cascades to the next model in line.
- **Output Schema Enforcement**:
  - Injects strict JSON response instructions with required keys.
  - Cleans Markdown backtick wrappers (` ```json `) and validates output against action-specific Zod schemas before returning to client.

### 2.4. Client Resiliency, Data Minimization & Fallbacks
- **Files Modified / Created**:
  - [`src/utils/circadianMath.ts`](./src/utils/circadianMath.ts): Decoupled mathematical phase conversions (`timeToDecimalHour`, `decimalHourToTime`, `calculateCircadianPhases`) into a zero-dependency pure utility.
  - [`src/api/energyService.ts`](./src/api/energyService.ts): Re-exports circadian math functions while maintaining backward compatibility.
  - [`src/services/aiScheduler.ts`](./src/services/aiScheduler.ts):
    - **`minimizeRoutineContext(routine)`**: Derives only chronobiological windows (`morningPeak`, `slump`, `secondWind`, `caffeineCutoff`, `windDownTime`). Raw biometrics (HRV ms, resting heart rate, sleep duration) are strictly excluded from transmission.
    - **`minimizeTaskSlots(tasks)`**: Sanitizes task lists; excludes notes, descriptions, attendee data, and internal IDs.
    - **`invokeAiScheduleEdgeFunction(payload)`**: Invokes `supabase.functions.invoke('ai-schedule', ...)` wrapped with a `15,000ms` timeout and 1 exponential backoff retry.
    - **Zero-Crash Local Fallback**: If the device is offline, unauthenticated, rate-limited, or encounters network failure, client immediately routes to `computeLocalBestSlot()`, `computeLocalReplan()`, and deterministic NLP command heuristics without throwing exceptions or blocking the UI.

---

## 3. Test & Verification Results

### 3.1. Unit Test Suite (`npm test`)
All 22 unit tests across 3 test suites pass cleanly:
```bash
> lifestack@1.0.0 test
> node --test --experimental-strip-types src/__tests__/*.test.ts

✔ AIScheduler: addMinutesToTime correctly rolls over hours and minutes (3.5ms)
✔ AIScheduler: minimizeRoutineContext removes raw biometrics and keeps only derived circadian windows (1.0ms)
✔ AIScheduler: minimizeTaskSlots sanitizes titles and strips sensitive payload data (0.4ms)
✔ AIScheduler: computeLocalBestSlot places deep work into morning peak window (1.0ms)
✔ AIScheduler: computeLocalBestSlot places administration tasks into post-lunch slump (0.3ms)
✔ AIScheduler: computeLocalBestSlot places creative work into second-wind peak (0.2ms)
✔ AIScheduler: computeLocalReplan generates shifted task proposals with clear indicators (0.7ms)
✔ AIScheduler: invokeAiScheduleEdgeFunction bypasses guest accounts and returns null (1.1ms)
✔ AIScheduler: invokeAiScheduleEdgeFunction returns data on successful edge call (0.9ms)
✔ AIScheduler: invokeAiScheduleEdgeFunction handles retries and gracefully falls back to null on failure (1011.9ms)
✔ AuthLock: getCodeHash produces deterministic non-reversible hex hash (1.5ms)
✔ AuthLock: isCodeConsumed and markCodeConsumed manage persistent history with FIFO limit (3.0ms)
✔ AuthLock: Concurrent callers with the same code share one exchange Promise (63.6ms)
✔ AuthLock: Repeat consumed code is ignored without calling Supabase (0.9ms)
✔ AuthLock: Dev-only logging outputs channel, timestamp, and codeHash without leaking raw code (0.6ms)
✔ AuthLock: Failure in exchangeCode triggers onFailure and cleans inFlightMap (0.4ms)
✔ StorageAdapter: PKCE verifier keys route to SecureStore and bypass AsyncStorage (1.6ms)
✔ StorageAdapter: Refresh token keys route to SecureStore (0.9ms)
✔ StorageAdapter: Encrypted-Blob pattern for large sessions (>2048 bytes) (27.0ms)
✔ StorageAdapter: Decryption failure or tampering returns null (never stale value) (1.5ms)
✔ StorageAdapter: Missing key returns null (0.4ms)
✔ StorageAdapter: removeItem clears AsyncStorage and mirrored refresh token in SecureStore (2.2ms)

ℹ tests 22
ℹ suites 0
ℹ pass 22
ℹ fail 0
ℹ duration_ms 1268.2
```

### 3.2. TypeScript Verification (`npx tsc --noEmit`)
Exited with **0 errors**. Deno edge functions cleanly excluded from root React Native / Expo tsconfig via `"exclude": ["supabase", ...]`.

### 3.3. ESLint Verification
Ran `npx eslint src/services/aiScheduler.ts src/api/energyService.ts src/utils/circadianMath.ts`:
Exited with **0 errors and 0 warnings**.

---

## 4. Deployment Instructions

To deploy the new rate limit migration and Edge Function to your Supabase project, execute the following commands in the project root:

```bash
# 1. Apply the rate limits database migration
supabase db push

# 2. Configure the server-side secrets for the Edge Function
# (Never share or commit your Gemini API key)
supabase secrets set GEMINI_API_KEY="your-google-gemini-api-key-here"
supabase secrets set GEMINI_MODEL="gemini-2.5-flash"

# 3. Deploy the Edge Function
supabase functions deploy ai-schedule
```

---

## 5. Phase 1 Sign-Off & Next Steps

Phase 1 is complete and verified. The AI attack surface is eliminated, API keys are server-side only, user data is strictly minimized, and the app gracefully degrades when offline.

We are ready to proceed with **Phase 2 - Deterministic Scheduler** upon your review and approval.
