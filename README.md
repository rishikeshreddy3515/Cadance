# Cadence (`lifestack`)

Circadian-rhythm personal productivity and adaptive daily scheduling mobile application built with **Expo SDK 58**, **React Native**, **Supabase**, and **Google Gemini** (via Supabase Edge Functions).

---

## Architecture Overview

- **Mobile App (`src/`, `App.tsx`)**: Expo + React Native + Zustand + React Native Skia (`@shopify/react-native-skia`) + Reanimated + Supabase Auth (`expo-secure-store` backed).
- **Supabase Backend (`supabase/`)**:
  - **PostgreSQL + RLS migrations (`supabase/migrations/`)**: `profiles`, `tasks`, `routines`, `calendar_events`, `user_preferences`, `ai_rate_limits`, plus `handle_new_user()` profile trigger and `check_and_increment_ai_rate_limit` privilege lockdown.
  - **Edge Functions (`supabase/functions/`)**:
    - `ai-schedule`: Verifies user JWT (rejects guests), enforces per-user daily quotas via `service_role`, validates inputs/outputs with shared Zod v4 schemas (`supabase/functions/_shared/aiContract.ts`), strips raw biometric/calendar payloads, and calls Google Gemini via `x-goog-api-key` header.
    - `google-calendar-sync`: Proxies read-only Google Calendar sync (`calendar.readonly`) with pagination and token expiry checks.
- **Offline Fallback**: Deterministic circadian scheduling (`src/engine/circadianEngine.ts`) automatically runs offline or for guest sessions without faking AI responses.
- **Marketing Website (`website/`)**: Next.js 15 App Router + MDX blog + Tailwind CSS + Supabase waitlist API.

---

## Prerequisites & Setup

- **Node.js**: `>= 22.13.0` (pinned in `.nvmrc` at `24.19.0`; required for Expo SDK 58 and `node --test --experimental-strip-types`).
- **Environment variables (`.env`)**:
  ```dotenv
  EXPO_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
  EXPO_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
  ```
  > **Security rule**: Never place `GEMINI_API_KEY`, `EXPO_PUBLIC_GEMINI_API_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` in client code or `.env`. All AI keys live strictly in Supabase Edge Function secrets.

Install dependencies:

```powershell
npm install
npm --prefix website install
```

---

## Running & Verifying Locally

### Mobile App (Development Build Primary Path)

Cadence uses an **Android Development Build** (`expo-dev-client`) as the main runtime path because Health Connect, on-device calendar, and local notifications require native modules unavailable in stock Expo Go. Guest-mode UI-only checks in Expo Go may still run cleanly, but full hardware/native testing requires a dev build.

See [DEV_BUILD.md](DEV_BUILD.md) for full Windows JDK 17 + Android Studio + `adb` setup and EAS cloud build instructions.

```powershell
# Build & install local Android dev client on connected USB device / emulator
npx expo run:android

# Start Metro for an already-installed dev build
npx expo start --dev-client --clear

# Or build dev client APK / standalone test APK in EAS cloud:
npx eas-cli@latest build --profile development --platform android
npx eas-cli@latest build --profile preview --platform android

# Unit tests (Node built-in test runner + TypeScript strip-types)
npm test

# Strict TypeScript check & ESLint
npx tsc --noEmit
npx expo lint

# Expo SDK 58 dependency & config health
npx expo-doctor

# Verify production Android JS/Hermes bundle export
npx expo export --platform android
```

### Marketing Website (`website/`)

```powershell
npm --prefix website run typecheck
npm --prefix website run lint
npm --prefix website test
npm --prefix website run build
```

---

## Verified Gemini AI Models

Verified against `ai.google.dev` Gemini API model & deprecation docs:

- **Shut down**: `gemini-2.0-flash` (shut down June 1, 2026)
- **Deprecated / auto-rerouting**: `gemini-2.5-flash` (reroutes December 1, 2026)
- **Active primary model (`GEMINI_MODEL`)**: `gemini-3.8-flash`
- **Ordered fallbacks (`GEMINI_MODEL_FALLBACKS`)**: `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-2.5-flash-lite`

---

## Supabase Backend Deployment Commands (PowerShell)

Use `npx supabase` (or install Supabase CLI via Scoop: `scoop bucket add supabase https://github.com/supabase/scoop-bucket.git; scoop install supabase`):

```powershell
npx supabase login
npx supabase link --project-ref sdhmyrlprkwzpnqyoanm
npx supabase db push

# Set server-side secrets (never prefix custom secret names with SUPABASE_)
npx supabase secrets set `
  GEMINI_API_KEY="<YOUR_NEW_GEMINI_API_KEY>" `
  GEMINI_MODEL="gemini-3.8-flash" `
  GEMINI_MODEL_FALLBACKS="gemini-3.6-flash,gemini-3.5-flash-lite,gemini-2.5-flash-lite" `
  GOOGLE_CLIENT_ID="<YOUR_GOOGLE_OAUTH_CLIENT_ID>" `
  GOOGLE_CLIENT_SECRET="<YOUR_GOOGLE_OAUTH_CLIENT_SECRET>"

npx supabase functions deploy ai-schedule
npx supabase functions deploy google-calendar-sync
```

See [HUMAN_ACTIONS.md](HUMAN_ACTIONS.md) for Google Cloud OAuth, Supabase Dashboard Auth/deep-link configuration, Waitlist DB setup, and physical-device QA verification steps.
