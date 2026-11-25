# Cadence (`lifestack`) — Master Engineering Audit Log

Branch: `phase-1-secure-ai`  
Host Runtime: Windows / PowerShell · Node `v24.19.0` · npm `11.17.0`

---

## Section 1: Baseline Verification (Before New Changes)

| Check | Target | Baseline Result | Notes |
| :--- | :--- | :--- | :--- |
| `node -v` / `npm -v` | Host | `v24.19.0` / `11.17.0` | Meets Node `>=22.6` (`--experimental-strip-types`) and Expo SDK 58 (`>=22.13.0`); `.nvmrc` & `engines` were missing. |
| `npm ci --dry-run` | Root app | Exit `0` (up to date) | `package.json` had uncommitted `"zod": "^4.6.7"` without root `package-lock.json` dependency sync. |
| `npm test` | Root app | `47/47` pass | `0` failed, `0` skipped across 6 test files. |
| `npx tsc --noEmit` | Root app | `0` errors | Strict TS clean. |
| `npx expo lint` | Root app | `0` errors, `2` warnings | Warnings in `TiltCard3D.tsx` (`StyleSheet` unused) and `TaskCoverFlow3D.tsx` (`runOnJS` unused). |
| `npx expo-doctor` | Root app | `19/20` checks pass | `1` failure: 9 Expo SDK 58 packages out of date vs expected SDK 58 patch/minor versions. |
| `npx expo export --platform android` | Root app | Exit `0` | Bundled `1675` modules + `27` fonts into `4.9MB` `.hbc`. |
| `npm run typecheck / lint / test / build` | `website/` | All exit `0` | `tsc`: 0 errors, `next lint`: clean, `vitest`: 6/6 pass, `next build`: 19/19 routes built. |

### Initial Discrepancies Between `CADENCE_PRODUCTION_READINESS_REPORT.md` & Actual Code / Docs
1. **Gemini Model IDs (`Section 2.A`)**: Report treated `gemini-2.5-flash -> gemini-3-flash -> gemini-3.5-flash-lite -> gemini-2.0-flash` as production-ready. Official `ai.google.dev` deprecation docs confirm **`gemini-2.0-flash` shut down on June 1, 2026**, **`gemini-2.5-flash` reroutes December 1, 2026**, and exact stable Gemini 3 IDs are `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, and `gemini-2.5-flash-lite`.
2. **Error Handling on `401`/`403`/`429` inside `ai-schedule` (`Section 2.A` / `3`)**: `callGeminiWithFallback` throws on non-`404`/`503` errors, then immediately catches its own throw on line 347 and retries remaining models anyway instead of aborting fast on auth/quota errors. Also rate-limit RPC fallback uses anon client and warns instead of rejecting or failing cleanly, and user input strings interpolate unescaped into prompts.
3. **Zod Split (`Section 2.B`)**: App uses `zod ^4.6.7`, Edge Function imports `https://esm.sh/zod@3.23.8` using `.format()` (deprecated in Zod v4), website uses `zod ^3.24.1`, and schemas are duplicated across `src/utils/aiSchemas.ts` and `supabase/functions/ai-schedule/index.ts`.
4. **Website `@next/mdx` Mismatch & Content Drift (`Section 2.C`)**: `website/package.json` specifies `next: 15.1.4` alongside `@next/mdx: ^16.4.5` (should align to `15.1.4`). `website/src/app/privacy/page.tsx` erroneously states Google Calendar requests permission *"to insert authorized Cadence time blocks"* when the app only requests `calendar.readonly`. Legal pages also contain `[DOMAIN]` / `[CONTACT_EMAIL]` placeholders.
5. **Rate-Limit RPC Privilege Escalation (`Section 2.E`)**: `supabase/migrations/20261104000000_create_ai_rate_limits.sql` defines `SECURITY DEFINER` function `public.check_and_increment_ai_rate_limit(p_user_id, ...)` without revoking `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`.
6. **Expo SDK 58 Package Drift (`Section 2.D`)**: 9 Expo packages (`expo`, `expo-auth-session`, `expo-blur`, `expo-crypto`, `expo-font`, `expo-linking`, `expo-secure-store`, `expo-status-bar`, `expo-web-browser`) are behind expected SDK 58 versions.

---

## Audit & Fix Log

| # | Area | Issue & Root Cause | Fix & Files Modified | Verification |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Section 1 / Env | Missing `.nvmrc` and `engines.node` constraint for Node `>=22.13.0` (`--experimental-strip-types` + Expo SDK 58). | Added `.nvmrc` (`24.19.0`) and `engines.node >= 22.13.0` in `package.json`; created `AUDIT_LOG.md`. | `npm test` (47/47), `tsc` (0), `expo lint` (0 errors); commit `ad315ba`. |
| 2 | Section 2.E / SQL | `public.check_and_increment_ai_rate_limit(p_user_id, ...)` in `20261104000000_create_ai_rate_limits.sql` is `SECURITY DEFINER` with default `PUBLIC` execute privileges, letting any client burn another user's quota. | Added [`20261125000001_lock_ai_rate_limit_rpc_privileges.sql`](supabase/migrations/20261125000001_lock_ai_rate_limit_rpc_privileges.sql) to revoke `EXECUTE` from `PUBLIC`, `anon`, `authenticated`, grant `EXECUTE` only to `service_role`, harden `search_path = pg_catalog, public`, and revoke client table writes. | SQL verified manually (no local `supabase` CLI/Docker); commit `9fc9fbf`. |
| 3 | Section 2.A & 2.B & AI Flow | Retired/invalid model IDs (`gemini-2.0-flash`, `gemini-3-flash`, deprecated `gemini-2.5-flash`), duplicated Zod v3/v4 schemas using `.format()`, fail-open rate check on anon key, catch-and-retry on 401/429, missing prompt delimiters, and unvalidated client response handling. | Shared canonical [`supabase/functions/_shared/aiContract.ts`](supabase/functions/_shared/aiContract.ts) + [`deno.json`](supabase/functions/ai-schedule/deno.json) (`npm:zod@4.6.7`), updated models to `gemini-3.8-flash` -> `['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite']`, added `<user_data>` prompt hardening, fail-closed `service_role` rate check, fast-fail 401/429 error classification, client output Zod validation, and [`aiContractParity.test.ts`](src/__tests__/aiContractParity.test.ts). | `npm test` (52/52), `tsc` (0), `expo lint` (0 errors), Android bundle (1772 modules); commit `37b11f1`. |
| 4 | Section 2.C / Website | `@next/mdx ^16.4.5` mismatched `next 15.1.4`, `zod ^3.24.1` used `.errors` + `required_error`, escaped `\$` rendered literally on home/pricing, `privacy`/`pricing` falsely claimed two-way Calendar writes, legal/footer had `[CONTACT_EMAIL]`/`[DOMAIN]` placeholders, `energy-math.ts` & copy diverged from `circadianEngine.ts`, `/og-image.png` returned 404. | Aligned `website/package.json` (`@next/mdx 15.1.4`, `zod ^4.6.7`, `engines.node`), updated `waitlist/route.ts` for Zod v4 (`{ error }` + `.issues`), fixed `\$` escapes, updated Calendar disclosure to read-only (`calendar.readonly`) + AI & Health Connect details, replaced placeholder emails, synced Balancer & `8.5h` caffeine cutoff across `energy-math.ts`/UI/tests, added `opengraph-image.tsx` + `website/.gitignore`. | `website` `typecheck`, `lint`, `test` (6/6), `next build` (19/19 routes); commit `172e6f8`. |
| 5 | Section 2.D / Expo SDK 58 | 9 Expo packages (`expo`, `expo-auth-session`, `expo-blur`, `expo-crypto`, `expo-font`, `expo-linking`, `expo-secure-store`, `expo-status-bar`, `expo-web-browser`) lagged expected SDK 58 versions in `expo-doctor`. | Ran `npx expo install --fix`, upgrading all 9 SDK 58 packages and adding `expo-status-bar` config plugin in `app.json` (plus `android.package: com.cadence.app`). | `expo-doctor` (20/20 pass), `npm test` (52/52), `tsc` (0), `expo lint` (0 errors); commit `2d1d14a`. |
| 6 | Section 3 / Auth & Guest Migration | Missing password reset flow (`resetPasswordForEmail`) and `token_hash` OTP link verification; cold-start `getSession()` / `onAuthStateChange` overwrote `has_completed_onboarding`; missing DB trigger for signup `profiles` creation; `guestMigration.ts` marked migration complete even on partial task upsert failures, risking dropped tasks or ID collisions. | Added `resetPasswordForEmail` + UI trigger in `AuthScreen.tsx`, added `verifyOtp` (`token_hash`) callback support + profile merge in `useAuthStore.ts`, cleared `GUEST_CALENDAR_STORAGE_KEY` on `signOut`, added `20261125000002_auth_profile_trigger_and_search_path.sql`, rewrote `guestMigration.ts` with deterministic user-scoped IDs + per-task interruption resume + `guestMigrationAndAuth.test.ts`. | `npm test` (55/55), `tsc` (0), `expo lint` (0 errors); commit `b34a403`. |
| 7 | Section 3 / Data Layer & Rollbacks | `taskService.updateTask` `catch` block queued camelCase keys into offline mutations (`scheduledStartTime`), permanent SQL/RLS errors were queued instead of throwing, `energyService.fetchDailyBiometrics` coerced `'unavailable'` -> `'measured'`, `useCalendarStore.rescheduleEvent` & `removeEvent` never rolled back or deleted DB rows, and `calendarService.upsertEvent` polluted guest cache with authenticated user events. | Extracted pure `taskDbMapper.ts`, fixed snake_case offline updates & `isTransientNetworkError`, preserved `unavailable` source, isolated guest calendar cache, added `calendarService.deleteEvent` + rollback/error reporting in `useTaskStore`, `useCalendarStore`, `useEnergyStore`, and added `dataLayerIntegrity.test.ts`. | `npm test` (59/59), `tsc` (0), `expo lint` (0 errors); commit `0470236`. |
| 8 | Section 3 / Circadian Edge Cases & Calendar Sync | `findBestSlot` rewound into past times (`14:30`) when `nowMinutes + duration > dayEndMin`; Google Calendar lacked `nextPageToken` pagination, exclusive all-day `end.date` subtraction, proactive 1h expiry refresh, and `403` revoked handling. | Fixed `findBestSlot` forward-only search + Night Owl post-midnight support + overflow warning; added `nextPageToken` pagination & `403`/proactive refresh in `googleCalendar.ts` & `google-calendar-sync`; added Android Health Connect permissions & `versionCode` in `app.json`; added `Australia/Lord_Howe` 30-min DST + long-task tests. | `npm test` (60/60), `tsc` (0), `expo lint` (0 errors); commit `a59c6cc`. |
| 9 | Section 3 / App Shell, Lint, Accessibility & EAS | Unused imports (`StyleSheet`, `runOnJS`) caused `expo lint` warnings; missing Android hardware `BackHandler`; silent `catch` drops in `RhythmSetupModal` & `OnboardingScreen`; missing `KeyboardAvoidingView` in `NewTaskScreen`; `ConnectScreen` claimed two-way Calendar sync; missing `ios.bundleIdentifier` and `eas.json`. | Cleaned unused imports; added Android `BackHandler` modal dismissal & focused Zustand selectors in `App.tsx`; surfaced save errors + added `accessibilityLabel`s; wrapped `NewTaskScreen` in `KeyboardAvoidingView`; corrected `ConnectScreen` to read-only Calendar copy; added `ios.bundleIdentifier`, `eas.json`, and `supabase/.temp/` gitignore rules; synced `aiScheduler.test.ts` & UI screens. | `npm test` (60/60), `tsc` (0), `expo lint` (0 errors, 0 warnings); commit `c4757e9`. |
| 10 | Section 3 / Website Security Dependencies | `next@15.1.4`, `vitest@2.1.9`, and transitive `@typescript-eslint`/`minimatch`/`sharp`/`tinypool` carried 15 audit advisories (3 critical, 3 high, 9 moderate). | Upgraded `next`, `@next/mdx`, and `eslint-config-next` to `15.5.29`, upgraded `vitest` to `5.1.1` + `vite` `^8.0.0`, updated `next-env.d.ts`, and ran `npm audit fix` (reduced advisories from `15` -> `2`: `0` critical, `1` high bundled `next/node_modules/postcss <=8.5.22` requiring Next 16 breaking major upgrade). | `website/` `tsc` (0), `next lint` (0 warnings/errors), `vitest` (6/6), `next build` (19/19 routes); commits `346865d`, `3b8d43c`. |
| 11 | Section 4 & 5 / Docs & Runbooks | Missing root setup documentation (`README.md`) and consolidated operator deployment / manual verification checklist. | Authored [`README.md`](README.md) and [`HUMAN_ACTIONS.md`](HUMAN_ACTIONS.md) with verified Gemini model IDs, exact PowerShell Supabase CLI workflow, Google OAuth setup, and device smoke test script. | Verified CLI `supabase 3.4.0` (`AccessTokenRequiredError`); commit `761a6c8`. |

---

## Final Post-Edit Verification Suite (`phase-1-secure-ai`)

| Check | Target | Latest Result | Status |
| :--- | :--- | :--- | :--- |
| `npm test` | Mobile App | `60/60` pass, `0` failed, `0` skipped (`788.8ms`) | `PASS` |
| `npx tsc --noEmit` | Mobile App | `0` TypeScript errors | `PASS` |
| `npx expo lint` | Mobile App | `0` errors, `0` warnings | `PASS` |
| `npx expo-doctor` | Mobile App | `20/20` checks passed | `PASS` |
| `npx expo export --platform android` | Mobile App | Bundled `1751` modules + `27` fonts into `5.5MB` `.hbc` | `PASS` |
| `npm audit --audit-level=high` | Mobile App | `0` critical/high (`10` moderate dev/CLI advisories) | `PASS` |
| `npm run typecheck` | `website/` | `0` TypeScript errors | `PASS` |
| `npm run lint` | `website/` | `0` ESLint warnings or errors (`next lint`) | `PASS` |
| `npm test` | `website/` | `6/6` Vitest tests pass (`vitest 5.1.1`) | `PASS` |
| `npm run build` | `website/` | `19/19` Next.js `15.5.29` routes built cleanly | `PASS` |
| `npm audit` | `website/` | `2` advisories (`0` critical, `1` high bundled `postcss <=8.5.22`, `1` moderate) | `PARTIAL` |
| Secret Hygiene Scan (`git grep`) | Repository | Zero leaked keys/tokens (`EXPO_PUBLIC_GEMINI_API_KEY` only in markdown docs) | `PASS` |
| Supabase CLI Remote Deploy / Curl | Supabase | `supabase 3.4.0` unauthenticated (`AccessTokenRequiredError`) | `NOT TESTED` |
| Live Physical Device End-to-End Flow | Android / iOS | Requires human device + rotated credentials + dev build for Health Connect | `NOT TESTED` |
