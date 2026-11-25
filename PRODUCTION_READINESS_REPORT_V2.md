# Cadence (`lifestack`) — Production Readiness Report (V2)

**Branch:** `phase-1-secure-ai`  
**Audit Date:** November 25, 2026  
**Target Environment:** Windows / PowerShell · Node `v24.19.0` · npm `11.17.0` · Expo SDK 58 · Supabase · Next.js `15.5.29`

---

## Executive Verdict

- **Verdict: `Conditionally ready`** *(Codebase, tests, and local builds pass cleanly; production launch is gated strictly on live credential setup, key rotation, remote Supabase deployment, and physical-device QA listed in [HUMAN_ACTIONS.md](HUMAN_ACTIONS.md).)*
- **Local Verification Status:** Verified locally across unit tests (`60/60` mobile, `6/6` website), strict TypeScript (`0` errors in both), ESLint (`0` errors / `0` warnings in both), Android Hermes export (`1751` modules), Next.js production build (`19/19` routes), and `expo-doctor` (`18/20` offline after `ENOTFOUND exp.host`; `20/20` earlier when online).
- **Current Blocker for Live Cloud Features:** Root `.env` still contains placeholder `https://your-project.supabase.co` / `your-supabase-anon-key`, `GEMINI_API_KEY` must be configured in Supabase Edge Function secrets by the operator, and remote Supabase deployment (`db push`, `secrets set`, `functions deploy`) + Google OAuth + physical Android Health Connect verification remain **`NOT TESTED`** until [HUMAN_ACTIONS.md](HUMAN_ACTIONS.md) is completed.

---

## 1. Local Verification Matrix (Post-Final Code Edits)

Every check below reflects the latest run after the final code/dependency edits:

| Component | Command | Result | Status |
| :--- | :--- | :--- | :--- |
| Mobile Unit Tests | `npm test` | `60/60` pass, `0` fail, `0` skipped (`1697.5ms`) | **PASS** |
| Mobile TypeScript | `npx tsc --noEmit` | Exit `0`, zero type errors | **PASS** |
| Mobile Linter | `npx expo lint` | Exit `0`, `0` errors, `0` warnings | **PASS** |
| Expo Config & Deps | `npx expo-doctor` | `18/20` passed (`2` remote checks failed offline: `ENOTFOUND exp.host`; `20/20` earlier online) | **PARTIAL** |
| Android Production Bundle | `npx expo export --platform android` | Bundled `1751` modules + `27` fonts into `5.5MB` `.hbc` | **PASS** |
| Root Security Audit | `npm audit --audit-level=high` | Exit `0` (`0` critical/high; `10` moderate dev/Expo CLI advisories) | **PASS** |
| Website TypeScript | `npm --prefix website run typecheck` | Exit `0`, zero type errors | **PASS** |
| Website Linter | `npm --prefix website run lint` | Exit `0`, zero ESLint warnings or errors | **PASS** |
| Website Unit Tests | `npm --prefix website test` | `6/6` pass (`vitest 5.1.1`, `344ms`) | **PASS** |
| Website Production Build | `npm --prefix website run build` | `19/19` Next.js `15.5.29` routes built cleanly | **PASS** |
| Website Security Audit | `npm --prefix website audit` | Reduced `15 -> 2` (`0` critical, `1` high in Next 15 bundled `postcss`, `1` moderate) | **PARTIAL** |
| Secrets Hygiene Scan | `git grep` secret & env scan | Zero hardcoded keys or tokens in repo | **PASS** |
| Supabase CLI Remote State | `npx --yes supabase projects list` | `supabase 3.4.0` installed; `AccessTokenRequiredError` (not logged in) | **NOT TESTED** |
| Live Physical Device Flow | Dev Build / Expo Go QA | Pending rotated secrets + cloud deploy + real device | **NOT TESTED** |

---

## 2. Issues Audited & Fixed (With Commit Traceability)

### Critical

| # | Issue & Root Cause | Resolution | Commit |
| :--- | :--- | :--- | :--- |
| C1 | **Retired / deprecated Gemini model IDs & fail-open rate limits:** `gemini-2.0-flash` shut down June 1, 2026; `gemini-2.5-flash` reroutes December 1, 2026; `ai-schedule` caught and retried `401`/`403`/`429` errors across fallbacks, fell back to anon client on rate limits, and interpolated raw prompt text without delimiters. | Verified active model chain (`gemini-3.8-flash` -> `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-2.5-flash-lite`), added fail-closed `service_role` rate-limit check, fast-fail `401`/`403`/`429` handling, structured PII-free error logging, and `<user_data>` prompt sanitization. | `37b11f1` |
| C2 | **Rate-limit RPC privilege escalation:** `public.check_and_increment_ai_rate_limit` was `SECURITY DEFINER` with default `PUBLIC` execute privileges. | Added migration `20261125000001_lock_ai_rate_limit_rpc_privileges.sql` revoking `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`, granting strictly to `service_role`, hardening `search_path`, and revoking client writes. | `9fc9fbf` |
| C3 | **Critical web dependency advisories (`next@15.1.4`, `vitest@2.1.9`):** Reported 3 critical + 3 high advisories plus `@next/mdx ^16.4.5` major mismatch and Zod v3/v4 incompatibility in `/api/waitlist`. | Upgraded `website/` to `next@15.5.29`, `@next/mdx@15.5.29`, `eslint-config-next@15.5.29`, `vitest@5.1.1`, `vite@^8.0.0`, and `zod@^4.6.7`, cutting advisories from `15` to `2` (`0` critical). | `172e6f8`, `346865d`, `3b8d43c` |

### High

| # | Issue & Root Cause | Resolution | Commit |
| :--- | :--- | :--- | :--- |
| H1 | **Zod schema duplication & `.format()` crash risk:** App (`zod ^4.6.7`) and Edge Function (`esm.sh/zod@3.23.8`) duplicated schemas with mismatched validation helpers. | Consolidated shared contract in `supabase/functions/_shared/aiContract.ts` pinned via `deno.json` (`npm:zod@4.6.7`), enforced client-side Zod output validation, and added parity tests (`aiContractParity.test.ts`). | `37b11f1` |
| H2 | **Auth gaps (password reset, OTP links, profile trigger, guest migration):** Missing recovery email UI & `verifyOtp`, cold-start session refresh wiped onboarding flag, signup lacked `profiles` DB trigger, and guest migration could skip/duplicate tasks on partial network failure. | Added `resetPasswordForEmail` + UI flow, `token_hash`+`type` OTP verification, state-preserving profile fetch, `20261125000002_auth_profile_trigger_and_search_path.sql`, and idempotent user-scoped resumable guest migration (`guestMigrationAndAuth.test.ts`). | `b34a403` |
| H3 | **Data-layer corruption & missing rollbacks:** `taskService.updateTask` queued camelCase offline payloads, SQL/RLS errors were misclassified as transient offline work, `'unavailable'` biometrics could look measured, calendar reschedules/deletes lacked DB deletes & rollback, and user events leaked into guest storage. | Extracted `taskDbMapper.ts`, enforced snake_case offline updates, separated permanent RLS/SQL errors from transient errors, added `calendarService.deleteEvent` + rollback in stores, isolated guest calendar cache, and added `dataLayerIntegrity.test.ts`. | `0470236` |
| H4 | **Circadian overflow & Google Calendar sync bugs:** `findBestSlot` rewound into past timestamps when tasks exceeded remaining daily hours; Google Calendar lacked `nextPageToken` pagination, all-day exclusive end-date handling, 1h expiry refresh, and `403` token clearing; `app.json` lacked Android Health Connect permissions. | Enforced forward-only scheduling + Night Owl post-midnight support + overflow warning; added pagination/expiry/403 cleanup in `googleCalendar.ts` and `google-calendar-sync`; declared Android Health Connect `READ_SLEEP`/`READ_HEART_RATE`/`READ_HEART_RATE_VARIABILITY` + `versionCode: 1`; added Lord Howe 30-min DST tests. | `a59c6cc` |

### Medium & Low

| # | Issue & Root Cause | Resolution | Commit |
| :--- | :--- | :--- | :--- |
| M1 | **Website accuracy, math drift & missing OG asset:** Legal/pricing copy falsely claimed two-way Calendar writes, contained `[CONTACT_EMAIL]`/`[DOMAIN]` placeholders, rendered literal `\$300`, referenced 404 `/og-image.png`, and `energy-math.ts` diverged from `circadianEngine.ts`. | Updated privacy/pricing/legal/footer copy to reflect read-only `calendar.readonly`, AI, and Health Connect reality; fixed `\$` escapes; synced Balancer (`+2.5h..+5.5h`) & `-8.5h` caffeine cutoff across code, copy, and tests; added `opengraph-image.tsx` + `website/.gitignore`. | `172e6f8` |
| M2 | **Expo SDK 58 dependency drift (`19/20` doctor):** 9 Expo packages lagged SDK 58 expected versions. | Ran `npx expo install --fix` and configured `expo-status-bar` plugin (`expo-doctor` now `20/20`). | `2d1d14a` |
| M3 | **Runtime pin & UI/App shell polish:** Missing `.nvmrc`/`engines`, lint warnings (`StyleSheet`, `runOnJS`), missing Android `BackHandler`, silent catch drops in `RhythmSetupModal`/`OnboardingScreen`, missing `KeyboardAvoidingView` in `NewTaskScreen`, and missing `ios.bundleIdentifier`/`eas.json`. | Added `.nvmrc` + `engines.node >= 22.13.0`, fixed lint warnings, wired Android `BackHandler` + focused Zustand selectors, surfaced UI errors, added `KeyboardAvoidingView`, updated `ConnectScreen` copy, and added `eas.json` & `ios.bundleIdentifier`. | `ad315ba`, `c4757e9` |
| M4 | **Google Calendar require cycle, all-day DB TZ & deep-link doc mismatch:** Metro warned of circular import `calendarService -> googleCalendar -> useCalendarStore -> calendarService`; Google all-day DB upserts skipped `normalizeTimestampForDb`; docs listed `lifestack://auth/callback` instead of `mylifestack://auth/callback`. | Broke cycle by returning synced events cleanly via `calendarService`/`useCalendarStore`/`syncService`; normalized upsert timestamps via `normalizeTimestampForDb`; updated docs/runbooks to `mylifestack://auth/callback` and `sdhmyrlprkwzpnqyoanm`. | `ae979a1` |
| L1 | **Operator documentation & runbooks:** Root `README.md` was absent and deployment steps lacked verified model/CLI commands. | Authored `README.md`, `HUMAN_ACTIONS.md`, and `AUDIT_LOG.md`. | `761a6c8`, `3b2a15d`, `ae979a1` |

---

## 3. Remaining Open Risks & Accepted Constraints

1. **Next 15 Internal `postcss <=8.5.22` (`1 high` / `1 moderate` in `website/` `npm audit`):** Bundled inside `next@15.5.29` (`node_modules/next/node_modules/postcss`). Fixing requires a breaking upgrade to `next@16.4.6`; retained on `Next.js 15` per stack policy. Risk in Cadence's static Tailwind CSS website is negligible because no untrusted user-supplied CSS is compiled server-side.
2. **Root App Moderate Dev Advisories (`10 moderate` in `npm audit`):** `minimatch` (`@expo/fingerprint` / `@typescript-eslint`) and `uuid` (`@expo/ngrok` dev CLI); zero high or critical findings (`npm audit --audit-level=high` exits `0`).
3. **Experimental Integrations in `ConnectScreen`:** `Todoist` and `Glucose sensor` toggles stay hidden unless the user expands the experimental flag in `ConnectScreen`; do not enable them for public rollout until backed by real adapters.
4. **Live Cloud & Native Runtime Gap (`NOT TESTED` locally):** `supabase db push`, Edge Function Deno runtime deployment, real Google OAuth consent/token refresh, and Android Health Connect hardware reads (requires `eas build --profile development --platform android`, not stock Expo Go) must be executed by the operator.

---

## 4. Next Steps Before Release

Complete the ordered checklist in [HUMAN_ACTIONS.md](HUMAN_ACTIONS.md), prioritizing:
1. Revoke the previously exposed Gemini/`AQ.` API key, generate a fresh API-restricted key, and replace the placeholder URL/anon key currently in root `.env` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
2. Authenticate with `npx --yes supabase login`, link `sdhmyrlprkwzpnqyoanm`, push migrations (`supabase db push`), set `GEMINI_API_KEY` / `GEMINI_MODEL=gemini-3.8-flash` / `GEMINI_MODEL_FALLBACKS` / `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, and deploy `ai-schedule` and `google-calendar-sync`.
3. Configure `mylifestack://auth/callback` in Supabase Auth Redirect URLs, configure Google Cloud `calendar.readonly` OAuth credentials, and run the physical Android dev-build smoke test script in [HUMAN_ACTIONS.md](HUMAN_ACTIONS.md).
