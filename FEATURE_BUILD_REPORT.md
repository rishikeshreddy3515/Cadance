# Cadence (`lifestack`) — v1 Feature Build Report

**Branch:** `phase-1-secure-ai`
**Scope:** Android Personal-Use v1 (`Phases 1–7` + `Phase 9`; `Phase 8 Play Store Readiness` intentionally skipped and logged in [`FOLLOWUPS.md`](FOLLOWUPS.md)).

---

## 1. Phase-by-Phase Summary

| Phase | Feature / Scope | Key Files Changed / Added | Commit | Verification |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** | Android Development Build Setup (`expo-dev-client`, SDK/Build Properties, Build Guide) | [`app.json`](app.json), [`eas.json`](eas.json), [`DEV_BUILD.md`](DEV_BUILD.md), [`FOLLOWUPS.md`](FOLLOWUPS.md), [`README.md`](README.md) | `fe5db4f` | `tsc 0`, `npm test 60/60`, `expo lint 0` |
| **Phase 2** | Full Task Edit Mode, Conflict Warning, Duplicate & 5s Undo Delete | [`taskEditing.ts`](src/utils/taskEditing.ts), [`UndoDeleteSnackbar.tsx`](src/components/common/UndoDeleteSnackbar.tsx), [`useTaskStore.ts`](src/store/useTaskStore.ts), [`NewTaskScreen.tsx`](src/screens/NewTaskScreen.tsx), [`TaskDetailModal.tsx`](src/components/tasks/TaskDetailModal.tsx), [`TasksScreen.tsx`](src/screens/TasksScreen.tsx), [`TodayScreen.tsx`](src/screens/TodayScreen.tsx), [`taskEditing.test.ts`](src/__tests__/taskEditing.test.ts) | `50f3531` | `tsc 0`, `npm test 64/64`, `expo lint 0` |
| **Phase 3** | On-Device Calendar (`expo-calendar`) Two-Way Opt-In Sync & REST Removal | Removed `googleCalendar.ts` & `google-calendar-sync/`; added [`deviceCalendarMapper.ts`](src/utils/deviceCalendarMapper.ts), [`deviceCalendar.ts`](src/services/deviceCalendar.ts), [`20261125000003_add_task_calendar_event_id.sql`](supabase/migrations/20261125000003_add_task_calendar_event_id.sql), [`ConnectScreen.tsx`](src/screens/ConnectScreen.tsx), [`deviceCalendarMapper.test.ts`](src/__tests__/deviceCalendarMapper.test.ts) | `277acfb` | `tsc 0`, `npm test 67/67`, `expo lint 0` |
| **Phase 4** | Health Connect Read-Only Integration, Outlier Filter & Data Wipe | [`biometricAdjustment.ts`](src/utils/biometricAdjustment.ts), [`healthConnect.ts`](src/services/healthConnect.ts), [`circadianEngine.ts`](src/engine/circadianEngine.ts), [`EnergyStatusScreen.tsx`](src/screens/EnergyStatusScreen.tsx), [`ConnectScreen.tsx`](src/screens/ConnectScreen.tsx), [`biometricAdjustment.test.ts`](src/__tests__/biometricAdjustment.test.ts) | `a8cbd16` | `tsc 0`, `npm test 70/70`, `expo lint 0` |
| **Phase 5** | Timetable Import (Image, Camera, PDF, Offline `.xlsx`/`.csv`) & Locked Weekly Classes | [`20261125000004_create_timetable_classes.sql`](supabase/migrations/20261125000004_create_timetable_classes.sql), [`timetableContract.ts`](supabase/functions/_shared/timetableContract.ts), [`parse-timetable/index.ts`](supabase/functions/parse-timetable/index.ts), [`timetableParser.ts`](src/utils/timetableParser.ts), [`timetableImport.ts`](src/services/timetableImport.ts), [`useTimetableStore.ts`](src/store/useTimetableStore.ts), [`TimetableImportModal.tsx`](src/components/timetable/TimetableImportModal.tsx), [`timetableParser.test.ts`](src/__tests__/timetableParser.test.ts) | `5990636` | `tsc 0`, `npm test 76/76`, `expo lint 0` |
| **Phase 6** | Local Notifications (`expo-notifications`), Android Channels & Quiet Hours | [`notificationCopy.ts`](src/constants/notificationCopy.ts), [`notificationPlan.ts`](src/utils/notificationPlan.ts), [`notificationScheduler.ts`](src/services/notificationScheduler.ts), [`useNotificationStore.ts`](src/store/useNotificationStore.ts), [`NotificationSettingsModal.tsx`](src/components/notifications/NotificationSettingsModal.tsx), [`App.tsx`](App.tsx), [`notificationPlan.test.ts`](src/__tests__/notificationPlan.test.ts) | `834206c` | `tsc 0`, `npm test 79/79`, `expo lint 0` |
| **Phase 7** | Basic Focus Session Timer, Ongoing Notification, Completion & Daily Streak Stats | [`focusSessionMath.ts`](src/utils/focusSessionMath.ts), [`useFocusStore.ts`](src/store/useFocusStore.ts), [`FocusSessionModal.tsx`](src/components/focus/FocusSessionModal.tsx), launch UI in [`TodayScreen.tsx`](src/screens/TodayScreen.tsx), [`TasksScreen.tsx`](src/screens/TasksScreen.tsx), [`TaskDetailModal.tsx`](src/components/tasks/TaskDetailModal.tsx), [`EventDetailModal.tsx`](src/components/calendar/EventDetailModal.tsx), [`focusSessionMath.test.ts`](src/__tests__/focusSessionMath.test.ts) | `8e889d3` | `tsc 0`, `npm test 81/81`, `expo lint 0` |

---

## 2. Final Post-Edit Verification Results

| Check | Outcome | Exact Output Summary |
| :--- | :--- | :--- |
| `npm test` (Mobile Unit Tests) | **PASS** | **81/81** tests passed (`0` failed, `0` skipped, `1700.06ms`) across all test suites |
| `npx tsc --noEmit` | **PASS** | `0` TypeScript errors |
| `npx expo lint` | **PASS** | `0` ESLint errors, `0` warnings |
| `npx expo-doctor` | **PASS** | **20/20** checks passed |
| `npx expo export --platform android` | **PASS** | Bundled **1901** modules + **27** fonts into `6.1MB` `.hbc` bundle (`52.5s`, temporary export dir removed) |
| `npm audit --audit-level=high` | **PASS** | `0` critical or high vulnerabilities (`10` moderate dev/transitive advisories) |
| `website/` (`typecheck`, `lint`, `test`, `build`) | **PASS** | Typecheck `0`, ESLint `0`, Vitest `6/6` passed, Next.js `15.5.29` built `19/19` routes cleanly |
| `git grep` secret scan | **PASS** | Zero leaked `AIza` / `AQ.Ab` secrets in tracked files |
| `npx expo run:android` (Local Native Build) | **NOT TESTED** | `java` not on PATH (`JAVA_HOME` unset, though `C:\Program Files\Android\Android Studio\jbr\bin\java.exe` exists) and `adb devices` reported `0` connected Android devices |
| Live Supabase Deploy & Physical Device E2E | **NOT TESTED** | Requires human Supabase CLI login, secret setup, function deployment, and running [`MANUAL_TEST_SCRIPT.md`](MANUAL_TEST_SCRIPT.md) on hardware |

---

## 3. Known Limitations & Explicitly Deferred Work

1. **Phase 8 (Play Store Launch Items — Deferred):**
   - Unique Play Store production package ID (`com.cadence.app` -> `com.<owner>.cadence` before first Play upload), monochrome Android notification icon asset, in-app account deletion Edge Function, JSON data export button, legal copy updates on `website/`, Health Connect Play Console declaration submission, and production `.aab` build are deferred in [`FOLLOWUPS.md`](FOLLOWUPS.md).
2. **Android Reboot Notification Persistence:**
   - Notifications use `expo-notifications` with inexact/default `bestEffort` OS delivery (no restricted `USE_EXACT_ALARM`). Reopening Cadence replans upcoming alerts automatically on launch/resume/timezone change; a native `BOOT_COMPLETED` receiver is documented in [`FOLLOWUPS.md`](FOLLOWUPS.md).
3. **Spreadsheet Formats:**
   - Modern Excel (`.xlsx`) and `.csv`/`.tsv` sheets parse locally offline via `read-excel-file/universal` (`readSheet`) or `parseCsvToGrid`; legacy `.xls` files display a clear message asking to export as `.xlsx` or `.csv`.

---

## 4. Top 3 Manual Actions Required Next

1. **Rotate Gemini API Key & Push Remote Supabase Updates (`HUMAN_ACTIONS.md`):**
   - Run `npx --yes supabase db push --remote` (applies all 6 migrations including `calendar_event_id` & `timetable_classes`), set your fresh `GEMINI_API_KEY` via `supabase secrets set`, and deploy **both** `ai-schedule` and `parse-timetable`.
2. **Verify Google OAuth Basic Profile Scope:**
   - Confirm Google Sign-In works smoothly with basic profile/email scopes (`calendar.readonly` was removed in Phase 3).
3. **Install Android Development Build & Run [`MANUAL_TEST_SCRIPT.md`](MANUAL_TEST_SCRIPT.md):**
   - Build via `npx eas-cli@latest build --profile development --platform android` (or set `JAVA_HOME` to Android Studio JBR + `npx expo run:android`) and walk through Sections 1–7 on your phone.
