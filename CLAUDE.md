# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Also read `AGENTS.md` (Expo SDK rules: fetch versioned docs for SDK 58 before touching Expo APIs, use `npx expo install`, never hand-edit `ios/`/`android/`).

## Project

Cadence (npm name `lifestack`): circadian-rhythm daily planner. Expo SDK 58 / React Native 0.88 / React 19, Zustand, Skia + Reanimated, Supabase (auth, Postgres+RLS, Edge Functions calling Google Gemini). Android is the primary target. Node >= 22.13 (`.nvmrc` pins 24.19.0).

`ARCHITECTURE.md` is a reverse-engineering analysis of a *third-party* app (Lifestack APK, Recoil/Axios) used as design reference — it does **not** describe this codebase. Same for `design_reference/`.

## Commands

```powershell
npm test                                   # all unit tests (node:test + --experimental-strip-types)
node --test --experimental-strip-types src/__tests__/taskUndo.test.ts   # single test file
node --test --experimental-strip-types --test-name-pattern="<regex>" src/__tests__/<file>.test.ts
npx tsc --noEmit                           # app typecheck (excludes tests, supabase, website)
npx tsc --noEmit -p src/__tests__          # test typecheck
npx expo lint
npx expo-doctor
npx expo export --platform android         # verify the Hermes bundle builds

npx expo run:android                       # local Android dev build
npx expo start --dev-client --clear        # Metro for an installed dev build
npx eas-cli@latest build --profile development|preview|production --platform android
```

A dev build (`expo-dev-client`) is required for Health Connect, device calendar, and notifications; Expo Go only covers guest-mode UI. `development` = debug APK with dev client, `preview` = standalone release APK, `production` = AAB. Setup details: `DEV_BUILD.md`.

Website (`website/`, Next.js 15, separate package): `npm --prefix website run typecheck|lint|test|build`.

Supabase: `npx supabase db push`, `npx supabase functions deploy ai-schedule` (also `parse-timetable`). Gemini/Google secrets live only in Edge Function secrets — never in the client or `.env` (client `.env` holds only `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`).

## Architecture

**No Expo Router.** Navigation is hand-rolled (see `AGENTS.md`): `App.tsx` holds the current tab (`NavTab` from `src/navigation/CadenceTabBar.tsx`) and a stack of modal booleans (Connect, NewTask, Replan, AI, Auth, notifications), with a single Android `BackHandler` that dismisses overlays in priority order. Screens live in `src/screens/`. Adding a screen/modal means wiring it into `App.tsx` (state + back-handler order).

**Startup:** `App.tsx` loads fonts, calls each store's `hydrate()` (auth, system, energy, tasks, calendar, timetable, notifications, focus), registers lifecycle hooks (`registerEnergyLifecycleHooks`, `registerTaskLifecycleHooks`), and replans notifications on resume/timezone change. Recent commits hardened this path against blank-screen startup — be careful changing hydration order or blocking on async work.

**State:** one Zustand store per domain in `src/store/`. Persistence goes through `src/utils/storage.ts` (`storage`, `STORAGE_KEYS`, `persistAtomEffect`) over AsyncStorage. Stores call each other directly (e.g. `useTaskStore` reads calendar/energy/timetable stores).

**Layering & testability:** pure logic lives in `src/utils/`, `src/engine/`, and parts of `src/services/` and is unit-tested by importing with explicit `.ts` extensions under plain Node. Keep those modules free of React Native / Expo imports (or load them lazily, as `aiScheduler.ts` does with `supabaseClient`) so `npm test` keeps working. Native integrations are in `src/services/` (`healthConnect`, `deviceCalendar` via `expo-calendar`, `notificationScheduler`, `timetableImport`, `syncService`, `guestMigration`); Supabase data access in `src/api/`.

**AI scheduling:** `src/services/aiScheduler.ts` calls the `ai-schedule` Edge Function; when offline, signed-out, or a guest, it falls back to the deterministic `src/engine/circadianEngine.ts` (never fakes AI output). Request/response Zod schemas are a single source of truth in `supabase/functions/_shared/aiContract.ts`, re-exported by `src/utils/aiSchemas.ts`; `timetableContract.ts` plays the same role for `parse-timetable`. `aiContractParity.test.ts` enforces this and that the Edge Function's `deno.json` zod version matches the app's — bump both together.

**Auth & guests:** Supabase auth with a custom storage adapter (`src/utils/storageAdapter.ts` + `cryptoStorage.ts`): PKCE verifier/refresh token in SecureStore, full session encrypted into AsyncStorage (works around Android SecureStore size limits). Guest mode is first-class; `guestMigration.ts` moves local data to the account on sign-in. Edge Functions reject guest JWTs.

**Backend:** schema, RLS, `handle_new_user()` profile trigger, and `ai_rate_limits` quota RPC are in `supabase/migrations/`. Edge Functions are Deno (excluded from the app tsconfig).

**Theme:** use tokens from `src/theme/` (`useTheme`, `tokens`, `colors`, `typography`; fonts Urbanist + Doto). `accessibilityContrast.test.ts` checks color contrast.

## Project docs

`FOLLOWUPS.md` (deferred work, e.g. Play Store readiness, reboot-persistent notifications), `HUMAN_ACTIONS.md` (manual OAuth/Supabase/device steps), `docs/DEVICE_TEST_CHECKLIST.md`, `MANUAL_TEST_SCRIPT.md`. Note: the README still mentions a `google-calendar-sync` Edge Function that no longer exists — calendar is on-device via `expo-calendar`.
