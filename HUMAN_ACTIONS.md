# Cadence — Manual Production Checklist & Operator Runbook

All automated v1 code implementation, local unit tests, static security scans, and bundle verification have been completed on branch `phase-1-secure-ai`. Complete the ordered manual steps below to connect your live Supabase project and install the Android development build on your device.

> **Note:** Phase 8 (Play Store AAB build, store listing assets, in-app account deletion, JSON data export, legal copy updates) is intentionally **deferred** (`MASTER PROMPT 2` personal-use scope) and tracked in [`FOLLOWUPS.md`](FOLLOWUPS.md).

---

## 1. Key Rotation & Local Environment Hygiene (Do First)

- [ ] **Revoke any previously shared/exposed Gemini API key** in Google AI Studio / Google Cloud Console (`APIs & Services -> Credentials`).
- [ ] **Create a fresh Gemini API key** restricted strictly to the **Generative Language API** (`generativelanguage.googleapis.com`). Never store it inside root `.env` or any `EXPO_PUBLIC_` variable.
- [x] Verify root `.env` contains ONLY public client Supabase config (`EXPO_PUBLIC_SUPABASE_URL=https://sdhmyrlprkwzpnqyoanm.supabase.co` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`, already verified set locally).
- [ ] Confirm `website/.env.local` (or hosting env vars) sets `NEXT_PUBLIC_SUPABASE_URL` and server-only `SUPABASE_SERVICE_ROLE_KEY` for `website/src/app/api/waitlist/route.ts`.

---

## 2. Supabase Migrations, Secrets & Edge Functions (PowerShell)

Because local Docker is not required when targeting your linked remote database, append `--remote` to `db push`:

- [ ] **1. Log in to Supabase CLI**:
  ```powershell
  npx --yes supabase login
  ```

- [ ] **2. Link your Supabase project**:
  ```powershell
  npx --yes supabase link --project-ref sdhmyrlprkwzpnqyoanm
  ```

- [ ] **3. Push all 6 SQL migrations to remote Postgres**:
  Applies `20261104000000_create_ai_rate_limits.sql`, `20261125000000_core_schema_rls_and_indexes.sql`, `20261125000001_lock_ai_rate_limit_rpc_privileges.sql`, `20261125000002_auth_profile_trigger_and_search_path.sql`, `20261125000003_add_task_calendar_event_id.sql` (`tasks.calendar_event_id`), and `20261125000004_create_timetable_classes.sql` (`public.timetable_classes`).
  ```powershell
  npx --yes supabase db push --remote
  ```

- [ ] **4. Set server-side Edge Function secrets**:
  ```powershell
  npx --yes supabase secrets set `
    GEMINI_API_KEY="<YOUR_NEW_GEMINI_API_KEY>" `
    GEMINI_MODEL="gemini-3.8-flash" `
    GEMINI_MODEL_FALLBACKS="gemini-3.6-flash,gemini-3.5-flash-lite,gemini-2.5-flash-lite"
  ```

- [ ] **5. Deploy both active Edge Functions**:
  ```powershell
  npx --yes supabase functions deploy ai-schedule
  npx --yes supabase functions deploy parse-timetable
  ```

- [ ] **6. Verify Waitlist table for marketing website** (`website/supabase/waitlist.sql`):
  - Apply `website/supabase/waitlist.sql` in the Supabase SQL Editor if hosting `website/`.

- [ ] **7. Smoke test `ai-schedule` and `parse-timetable` via `curl.exe`** *(using a real signed-in user JWT; guest tokens return 401 intentionally)*:
  ```powershell
  $USER_JWT = "<PASTE_SIGNED_IN_USER_ACCESS_TOKEN>"
  $ANON_KEY = "<PASTE_EXPO_PUBLIC_SUPABASE_ANON_KEY>"

  curl.exe -s -X POST "https://sdhmyrlprkwzpnqyoanm.supabase.co/functions/v1/ai-schedule" `
    -H "Authorization: Bearer $USER_JWT" `
    -H "apikey: $ANON_KEY" `
    -H "Content-Type: application/json" `
    -d '{"action":"best_slot","payload":{"taskTitle":"Deep coding","category":"deep_work","durationMinutes":45,"currentDate":"2026-11-25","nowMinutes":540,"timeZone":"Asia/Kolkata","chronotype":"MODERATE","wakeTime":"06:30","sleepTime":"22:30","peakWindow":"09:00-11:30","slumpWindow":"13:00-15:00","secondWindWindow":"16:30-18:30","existingSlots":[]}}'

  curl.exe -s -X POST "https://sdhmyrlprkwzpnqyoanm.supabase.co/functions/v1/parse-timetable" `
    -H "Authorization: Bearer $USER_JWT" `
    -H "apikey: $ANON_KEY" `
    -H "Content-Type: application/json" `
    -d '{"mode":"grid_text","fileName":"smoke.csv","gridText":"Row 1: Course | Day | Start | End\nRow 2: Math 101 | Mon | 09:00 | 10:15"}'
  ```

---

## 3. Supabase Dashboard & Google OAuth Setup

- [ ] **Supabase Dashboard -> Authentication -> URL Configuration**:
  - Set **Site URL** to `mylifestack://auth/callback`.
  - Add **Redirect URLs**:
    - `mylifestack://auth/callback`
    - Your dev client deep link / localhost if needed during testing.
- [ ] **Supabase Dashboard -> Authentication -> Providers**:
  - Enable **Email** provider (confirm recovery email template sends `?code=` PKCE or `?token_hash=&type=recovery` to `mylifestack://auth/callback`).
  - Enable **Google** provider with OAuth credentials from Google Cloud Console.
- [ ] **Google Cloud Console -> OAuth 2.0**:
  - **No Google Calendar API or `calendar.readonly` scope needed** (Calendar runs locally via `expo-calendar`).
  - Verify Google Sign-In works cleanly with **basic `openid profile email` scopes only**.
  - Add authorized redirect URI: `https://sdhmyrlprkwzpnqyoanm.supabase.co/auth/v1/callback`.

---

## 4. Build Android Development Client & Run Manual Device Tests

Stock Expo Go does **not** include native Health Connect (`react-native-health-connect`) or custom native permissions. Install a development build (`com.cadence.app`) using either option in [`DEV_BUILD.md`](DEV_BUILD.md):

- **Option A — Cloud EAS Build (No local JDK setup required):**
  ```powershell
  npx eas-cli@latest build --profile development --platform android
  # Or standalone shareable APK:
  npx eas-cli@latest build --profile preview --platform android
  ```
- **Option B — Local USB Build (Android Studio JBR verified on machine):**
  ```powershell
  $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
  $env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
  npx expo run:android
  ```

Once installed on your phone, walk through [`MANUAL_TEST_SCRIPT.md`](MANUAL_TEST_SCRIPT.md) to verify every feature end-to-end on real hardware.
