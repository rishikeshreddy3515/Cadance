# Cadence — Manual Production Checklist & Operator Runbook

All automated code repairs, local tests, static security scans, and builds have been completed locally. Because Supabase CLI authentication (`AccessTokenRequiredError`), live cloud credentials, Google Cloud Console OAuth settings, and physical Android/iOS devices are outside local CLI scope, complete the following ordered manual steps before production release.

---

## 1. Key Rotation & Local Environment Cleanup (Do First)

- [ ] **Revoke any previously exposed `AQ.` / Gemini API key** in Google AI Studio / Google Cloud Console (`APIs & Services -> Credentials`).
- [ ] **Create a new Gemini API key** restricted strictly to the **Generative Language API** (`generativelanguage.googleapis.com`). Never share it with client builds or `.env` files shipped with Expo.
- [ ] **Update local `.env` with real Supabase credentials** *(currently root `.env` still holds placeholder `https://your-project.supabase.co` and `your-supabase-anon-key`)*:
  - Root `.env` must contain ONLY:
    ```dotenv
    EXPO_PUBLIC_SUPABASE_URL=https://sdhmyrlprkwzpnqyoanm.supabase.co
    EXPO_PUBLIC_SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_KEY>
    ```
  - Never paste `GEMINI_API_KEY`, `EXPO_PUBLIC_GEMINI_API_KEY`, or any `SERVICE_ROLE` key into root `.env`.
  - Confirm `website/.env.local` (or hosting env vars) sets `NEXT_PUBLIC_SUPABASE_URL` and server-only `SUPABASE_SERVICE_ROLE_KEY` for `website/src/app/api/waitlist/route.ts`.

---

## 2. Supabase Database Migrations, Secrets & Edge Functions (PowerShell)

Use `npx --yes supabase` (verified `v3.4.0` locally) or install Supabase CLI (`scoop bucket add supabase https://github.com/supabase/scoop-bucket.git; scoop install supabase`):

- [ ] **1. Log in to Supabase CLI**:
  ```powershell
  npx --yes supabase login
  ```

- [ ] **2. Link your Supabase project**:
  ```powershell
  npx --yes supabase link --project-ref sdhmyrlprkwzpnqyoanm
  ```

- [ ] **3. Push all SQL migrations**:
  This applies `20261104000000_create_ai_rate_limits.sql`, `20261125000000_core_schema_rls_and_indexes.sql`, `20261125000001_lock_ai_rate_limit_rpc_privileges.sql`, and `20261125000002_auth_profile_trigger_and_search_path.sql`.
  ```powershell
  npx --yes supabase db push
  ```

- [ ] **4. Configure Edge Function secrets** *(note: custom secrets must NOT start with `SUPABASE_`)*:
  ```powershell
  npx --yes supabase secrets set `
    GEMINI_API_KEY="<YOUR_NEW_GEMINI_API_KEY>" `
    GEMINI_MODEL="gemini-3.8-flash" `
    GEMINI_MODEL_FALLBACKS="gemini-3.6-flash,gemini-3.5-flash-lite,gemini-2.5-flash-lite" `
    GOOGLE_CLIENT_ID="<YOUR_GOOGLE_OAUTH_CLIENT_ID>" `
    GOOGLE_CLIENT_SECRET="<YOUR_GOOGLE_OAUTH_CLIENT_SECRET>"
  ```

- [ ] **5. Deploy both Edge Functions**:
  ```powershell
  npx --yes supabase functions deploy ai-schedule
  npx --yes supabase functions deploy google-calendar-sync
  ```

- [ ] **6. Verify Waitlist table for marketing website** (`website/supabase/waitlist.sql`):
  - Apply `website/supabase/waitlist.sql` in the SQL Editor (or dedicated project) so `POST /api/waitlist` inserts cleanly.

- [ ] **7. Smoke test `ai-schedule` via `curl.exe`** *(replace placeholders with real signed-in user JWT and anon key)*:
  ```powershell
  # 1) Obtain an authenticated user JWT via sign-in (anonymous/guest tokens are intentionally rejected with 401):
  $USER_JWT = "<PASTE_SIGNED_IN_USER_ACCESS_TOKEN>"
  $ANON_KEY = "<PASTE_EXPO_PUBLIC_SUPABASE_ANON_KEY>"
  $URL = "https://sdhmyrlprkwzpnqyoanm.supabase.co/functions/v1/ai-schedule"

  curl.exe -s -X POST $URL `
    -H "Authorization: Bearer $USER_JWT" `
    -H "apikey: $ANON_KEY" `
    -H "Content-Type: application/json" `
    -d '{"action":"best_slot","payload":{"taskTitle":"Deep coding","category":"deep_work","durationMinutes":45,"currentDate":"2026-11-25","nowMinutes":540,"timeZone":"Asia/Kolkata","chronotype":"MODERATE","wakeTime":"06:30","sleepTime":"22:30","peakWindow":"09:00-11:30","slumpWindow":"13:00-15:00","secondWindWindow":"16:30-18:30","existingSlots":[]}}'
  ```

---

## 3. Supabase Dashboard & Google Cloud Console Setup

- [ ] **Supabase Dashboard -> Authentication -> URL Configuration**:
  - Set **Site URL** to `mylifestack://auth/callback` (or your production domain).
  - Add **Redirect URLs**:
    - `mylifestack://auth/callback`
    - Expo Go dev URL if testing via Expo Go (e.g., `exp://<YOUR_LAN_IP>:8081/--/auth/callback`)
- [ ] **Supabase Dashboard -> Authentication -> Providers**:
  - Enable **Email** provider (confirm password reset template links pass `token_hash` & `type` or PKCE `?code=` to `mylifestack://auth/callback`).
  - Enable **Google** provider with OAuth credentials from Google Cloud Console.
- [ ] **Google Cloud Console -> OAuth 2.0 & APIs**:
  - Enable **Google Calendar API**.
  - Request strictly the read-only scope used by the app: `https://www.googleapis.com/auth/calendar.readonly`.
  - Add authorized redirect URI: `https://sdhmyrlprkwzpnqyoanm.supabase.co/auth/v1/callback`.
  - Configure Android OAuth client ID with package `com.cadence.app` and your signing SHA-1 (`eas credentials` / debug keystore SHA-1).
  - Add your QA tester accounts under OAuth consent screen Test Users (or submit for verification before public launch).

---

## 4. Physical Device & Dev Build Smoke Test Script

Because native Android Health Connect (`react-native-health-connect`) cannot run inside stock Expo Go, build a development client for full hardware verification:

```powershell
npx eas-cli build --profile development --platform android
# OR local Android Studio SDK:
npx expo run:android
```

Execute in order on a physical Android/iOS device *(status remains `NOT TESTED` until run on real hardware against your live Supabase deployment)*:

- [ ] **Sign up & Email Verification**: Create a new account, tap verification link -> verify deep link opens app -> verify row exists in `public.profiles`.
- [ ] **Password Reset Flow**: Trigger "Forgot password?" on `AuthScreen`, follow recovery email link -> verify `token_hash` / `type=recovery` verifies cleanly into signed-in session.
- [ ] **First-Time Onboarding**: Complete wake/sleep/chronotype setup -> verify `profiles.has_completed_onboarding = true` and `routines` row persisted in Supabase.
- [ ] **Guest Mode + Guest Migration**: Enable Guest mode offline, add 2 tasks and a rhythm -> sign in to a real account -> verify local tasks migrate without duplicates and appear under the signed-in user.
- [ ] **AI Scheduling (`ai-schedule`)**:
  - Open **New Task** -> verify **Cadence AI** returns a contextual reason badge without error when online.
  - Enable Airplane Mode -> create/replan tasks -> verify deterministic **Offline schedule** fallback activates cleanly with explicit notice.
- [ ] **Ask Cadence & Replan**: Ask natural-language scheduling question and test "Running behind" replan + Apply Changes -> confirm task time updates and persists across app kill/restart.
- [ ] **Google Calendar Read-Only Sync**: Connect Google OAuth -> verify multi-day + all-day events load accurately on Today & Timeline without duplicates or off-by-one all-day dates.
- [ ] **Health Connect (Android Dev Build only)**: In Connect screen, enable Health Connect -> grant Sleep / Heart Rate / HRV permissions -> verify `source: "measured"` data updates readiness or stays clearly `"unavailable"` if no records exist.
- [ ] **Hardware Back & Layout Audit**: Verify Android hardware Back button dismisses active modals/sheets sequentially, keyboard avoids input fields cleanly in `NewTaskScreen` & `CadenceAISheet`, and both Dark & Light themes remain legible.
