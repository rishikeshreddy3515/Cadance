# Phase 1 Completion Report: Secure the AI Path

**Branch**: `phase-1-secure-ai`  
**Status**: Completed & Verified  
**Date**: November 4, 2026  
**Architect**: Staff Mobile Engineer & Security-Minded Architect  

---

## 1. Executive Summary

Phase 1 eliminates critical security vulnerability **CRIT-1** and resolves data leakage issues identified in [AUDIT.md](./AUDIT.md) (Sections 1 & 8).

All Gemini AI integrations have been secured behind an authenticated, rate-limited **Supabase Edge Function (`ai-schedule`)**. All AI keys have been purged from client configuration and storage. Client communication is strictly minimized (zero raw biometrics or full calendar descriptions transmitted). All user-facing references to "Gemini 2.5" have been updated to "Cadence AI". Deterministic local heuristics provide an instant, zero-crash fallback with non-blocking notifications.

---

## 2. Implementation Details

### 2.1. Client Key Scrubbing
- **Client Bundle**: Completely purged of any AI keys.
- **[`.env.example`](./.env.example)**: Removed `EXPO_PUBLIC_GEMINI_API_KEY`. Documented server-side secrets (`GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MODEL_FALLBACKS`).
- **[`.env`](./.env)**: Removed client-side key so Expo Metro bundler never inlines secrets into production or development builds.
- **Verification**: `git grep "EXPO_PUBLIC_GEMINI_API_KEY" src/` returns 0 results.

### 2.2. Supabase Migration: Per-User Daily Rate Limits
- **File**: [`supabase/migrations/20261104000000_create_ai_rate_limits.sql`](./supabase/migrations/20261104000000_create_ai_rate_limits.sql)
- **Table**: `public.ai_rate_limits` (`user_id UUID`, `date DATE`, `request_count INT`, `last_request_at TIMESTAMPTZ`, `PRIMARY KEY (user_id, date)`).
- **Row Level Security (RLS)**:
  - Enabled (`ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;`).
  - Read-only policy for authenticated users (`auth.uid() = user_id`).
  - **No client write access**: There are zero `INSERT` or `UPDATE` policies for client roles (`anon` / `authenticated`).
- **Atomic Stored Procedure**: `check_and_increment_ai_rate_limit(p_user_id UUID, p_max_daily INT DEFAULT 50)`
  - Runs with `SECURITY DEFINER`.
  - Atomically increments today's usage counter or inserts a new record, rejecting requests exceeding the daily quota (HTTP 429).

### 2.3. Supabase Edge Function: `ai-schedule`
- **File**: [`supabase/functions/ai-schedule/index.ts`](./supabase/functions/ai-schedule/index.ts)
- **Three Actions**:
  1. `best_slot`: Finds the optimal 15-minute slot for a new task based on chronotype peaks and dips.
  2. `replan`: Recalculates shifted task proposals when earlier meetings run over.
  3. `ask`: Handles conversational instructions (`ask` / `command` alias) to schedule, delay, or replan.
- **JWT & Authorization**:
  - Validates `Authorization: Bearer <jwt>` via `supabase.auth.getUser()`.
  - Strictly rejects anonymous and guest callers (`is_anonymous`, `guest-user-12345`, `guest*`) with HTTP 401.
- **Input Validation & Strict Size Capping**:
  - Enforced via Zod schemas: `taskTitle` ($\le 120$ chars), `triggerReason` ($\le 200$ chars), `prompt` ($\le 500$ chars), `durationMinutes` ($5 - 480$), task arrays ($\le 30$ items).
- **Data Minimization**:
  - Transmits strictly derived circadian windows (`morningPeak`, `slump`, `secondWind`, `caffeineCutoff`, `windDownTime`) and sanitized task titles/times.
  - Raw biometrics (HRV ms, resting heart rate, sleep duration) and full calendar notes are never accepted or transmitted.
- **Header-Based Authentication**:
  - Key is transmitted via `'x-goog-api-key': geminiApiKey` in HTTP request headers.
  - URL contains NO query parameters (`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`).
- **Model Fallback Logic & Official Docs Alignment**:
  - Reads `GEMINI_MODEL` (default: `gemini-2.5-flash`).
  - Reads `GEMINI_MODEL_FALLBACKS` (default: `gemini-2.0-flash,gemini-1.5-flash,gemini-1.5-pro`).
  - Automatically cascades to next model on HTTP 404 ("model not found") or HTTP 503.
  - **Model Choices & Rationale**:
    - **`gemini-2.5-flash`** (Primary): Google's latest multimodal flash model with state-of-the-art fast reasoning, low latency, and structured JSON output for scheduling tasks.
    - **`gemini-2.0-flash`** (Fallback 1): Stable production release with 1M token context and high throughput.
    - **`gemini-1.5-flash`** (Fallback 2): Long-term GA workhorse model with high quota limits and broad regional availability.
    - **`gemini-1.5-pro`** (Fallback 3): Deep reasoning fallback if flash capacity is constrained.
- **Output Validation**:
  - Validates model output against `BestSlotOutputSchema`, `ReplanOutputSchema`, or `AskOutputSchema`. Returns typed data or structured error code `INVALID_AI_RESPONSE`.

### 2.4. Mobile App Integration (`src/services/aiScheduler.ts`)
- Calls `supabase.functions.invoke('ai-schedule', ...)`.
- 15-second timeout via `Promise.race` + 1 retry with exponential backoff.
- On failure, offline state, or for guest users: routes to local chronobiology heuristics (`computeLocalBestSlot`, `computeLocalReplan`) with non-blocking notice `• Offline schedule`.
- Added `subscribeAiNotice` listener for UI banners and toasts.
- Updated all user-facing copy from "Gemini 2.5" to "Cadence AI" across [`CadenceAISheet.tsx`](./src/components/CadenceAISheet.tsx), [`NewTaskScreen.tsx`](./src/screens/NewTaskScreen.tsx), and [`ReplanScreen.tsx`](./src/screens/ReplanScreen.tsx).

---

## 3. Verification & Test Suite

All 31 unit tests across 4 test suites pass in ~500ms:
```bash
> lifestack@1.0.0 test
> node --test --experimental-strip-types src/__tests__/*.test.ts

✔ AIScheduler: addMinutesToTime correctly rolls over hours and minutes (1.4ms)
✔ AIScheduler: minimizeRoutineContext removes raw biometrics and keeps only derived circadian windows (1.1ms)
✔ AIScheduler: minimizeTaskSlots sanitizes titles and strips sensitive payload data (0.4ms)
✔ AIScheduler: computeLocalBestSlot places deep work into morning peak window (0.5ms)
✔ AIScheduler: computeLocalBestSlot places administration tasks into post-lunch slump (0.2ms)
✔ AIScheduler: computeLocalBestSlot places creative work into second-wind peak (0.2ms)
✔ AIScheduler: computeLocalReplan generates shifted task proposals with clear indicators (0.2ms)
✔ Zod Schema: BestSlotRequestSchema validates correct payload (8.0ms)
✔ Zod Schema: BestSlotRequestSchema enforces capped input size on taskTitle (max 120) (0.7ms)
✔ Zod Schema: BestSlotRequestSchema caps existingSlots to maximum 30 items (0.4ms)
✔ Zod Schema: ReplanRequestSchema validates correct payload and caps triggerReason (max 200) (3.8ms)
✔ Zod Schema: AskRequestSchema accepts either prompt or userPrompt and rejects empty input (1.5ms)
✔ Zod Schema: BestSlotOutputSchema validates well-formed model output and rejects malformed format (0.9ms)
✔ Zod Schema: ReplanOutputSchema validates suggested_changes structure (1.4ms)
✔ Zod Schema: AskOutputSchema validates actionType and payload unions (2.0ms)
✔ Model Fallback: resolveModelOrder uses GEMINI_MODEL env and defaults gracefully (1.6ms)
✔ Model Fallback: executeWithModelFallback passes key in request header and never in URL (0.8ms)
✔ Model Fallback: cascades to next model on 404 Model Not Found (0.4ms)
✔ Model Fallback: throws error if all fallback candidates fail (0.9ms)
✔ AuthLock: getCodeHash produces deterministic non-reversible hex hash (2.2ms)
✔ AuthLock: isCodeConsumed and markCodeConsumed manage persistent history with FIFO limit (3.6ms)
✔ AuthLock: Concurrent callers with the same code share one exchange Promise (63.6ms)
✔ AuthLock: Repeat consumed code is ignored without calling Supabase (0.7ms)
✔ AuthLock: Dev-only logging outputs channel, timestamp, and codeHash without leaking raw code (0.5ms)
✔ AuthLock: Failure in exchangeCode triggers onFailure and cleans inFlightMap (0.3ms)
✔ StorageAdapter: PKCE verifier keys route to SecureStore and bypass AsyncStorage (1.8ms)
✔ StorageAdapter: Refresh token keys route to SecureStore (0.3ms)
✔ StorageAdapter: Encrypted-Blob pattern for large sessions (>2048 bytes) (26.7ms)
✔ StorageAdapter: Decryption failure or tampering returns null (never stale value) (1.5ms)
✔ StorageAdapter: Missing key returns null (0.5ms)
✔ StorageAdapter: removeItem clears AsyncStorage and mirrored refresh token in SecureStore (1.2ms)

ℹ tests 31
ℹ suites 0
ℹ pass 31
ℹ fail 0
ℹ duration_ms 508.7
```

- **TypeScript (`npx tsc --noEmit`)**: Clean (0 errors).
- **ESLint**: Clean (0 errors, 0 warnings on modified files).

---

## 4. Exact Deployment Runbook

Follow these exact steps in order to deploy the database migration and the Edge Function:

### Step 1: Install Supabase CLI
```bash
# Windows (via Scoop)
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
scoop install supabase

# OR via npm (cross-platform)
npm install -g supabase
```

### Step 2: Login to Supabase CLI
```bash
supabase login
```
*(Opens browser to generate and authenticate an access token)*

### Step 3: Link Project
```bash
# Use your Supabase project ref (found in your project dashboard URL)
supabase link --project-ref sdhmyrlprkwzpnqyoanm
```

### Step 4: Set Server-Side Secrets
*(Note: Secret names must NOT start with `SUPABASE_`)*
```bash
supabase secrets set GEMINI_API_KEY="YOUR_ACTUAL_GOOGLE_GEMINI_KEY"
supabase secrets set GEMINI_MODEL="gemini-2.5-flash"
supabase secrets set GEMINI_MODEL_FALLBACKS="gemini-2.0-flash,gemini-1.5-flash,gemini-1.5-pro"
```

### Step 5: Push Database Migration
```bash
supabase db push
```

### Step 6: Deploy Edge Function
```bash
supabase functions deploy ai-schedule
```

### Step 7: Verify via cURL Test
Test the Edge Function using an authenticated Supabase user JWT:

```bash
curl -i --location --request POST 'https://sdhmyrlprkwzpnqyoanm.supabase.co/functions/v1/ai-schedule' \
  --header 'Authorization: Bearer YOUR_USER_ACCESS_TOKEN' \
  --header 'Content-Type: application/json' \
  --data '{
    "action": "best_slot",
    "taskTitle": "Product Roadmap Strategy",
    "category": "deep_work",
    "durationMinutes": 60,
    "derivedRoutine": {
      "wakeTime": "06:30",
      "sleepTime": "22:30",
      "morningPeak": { "start": "08:30", "end": "11:00" },
      "slump": { "start": "13:00", "end": "15:30" },
      "secondWind": { "start": "16:30", "end": "18:00" },
      "caffeineCutoff": "14:00",
      "windDownTime": "21:30"
    },
    "existingSlots": []
  }'
```

Expected response:
```json
{
  "success": true,
  "data": {
    "suggested_start_time": "08:30",
    "suggested_end_time": "09:30",
    "reason": "Placed in morning peak focus window for high-cognitive strategy."
  }
}
```
