# Cadence v2 — Changes Summary (`phase-1-secure-ai`)

All changes below were implemented across Phases 0–7 on branch `phase-1-secure-ai`. Note that automated verification covers TypeScript (`npx tsc --noEmit`), Expo lint (`npx expo lint`), unit tests (`npm test`), and `npx expo-doctor`; **no changes have been verified on a physical Android phone in this session** (see [DEVICE_TEST_CHECKLIST.md](./DEVICE_TEST_CHECKLIST.md)).

---

## Commit History (Phases 0–7)

| Phase | Commit | Summary |
| --- | --- | --- |
| Phase 0 | `a1b5e37` | Fix wake time (`08:00`) and bedtime (`00:30`) reset bug across sync and midnight |
| Phase 1 | `5b6c9e3` | Fix replan validation, honest offline/timeout banners, seed names, and safe-area/modal overlaps |
| Phase 2 | `9264117` | Replace typed and chip time entries with native clock/date/duration pickers and `tabular-nums` |
| Phase 3 | `f2ccdae` | Redesign Today screen, move My rhythm & Connections into Me, simplify tab bar (`Today` / `+` / `Week` / `Me`), retire bloated screens |
| Phase 4 | `4a6a220` | Replace scientific jargon and exclamation marks with plain-language copy across client & AI Edge Function prompt |
| Phase 5 | `0afa1ed` | Simplify add/edit task flow, add repeat rules, add unified 5-second Undo snackbar (`delete`, `complete`, `move`) |
| Phase 6 | `c0596be` | Build 7-day Week view merging tasks and imported timetable classes chronologically |
| Phase 7 | `5e11ebc` | Unify theme tokens (`>= 4.5:1` WCAG AA contrast in Moonlight & Daylight), accessibility targets/labels, 3-tip First-Run Guide, Send feedback & App version |

---

## Detailed Breakdown by Phase

### Phase 0 — Wake Time & Bedtime Reset Bug (`a1b5e37`)
- **Root cause:** Overnight bedtimes (such as `08:00` wake and `00:30` bed) wrapped sleep/caffeine calculations when raw hours were compared without +24h unwrapping, and incoming sync/default routine payloads (`isDefault: true` or baseline defaults `06:30`/`22:30`/`07:00`/`23:00`) could overwrite user-saved routines when hydration/sync raced or crossed midnight.
- **Fix:**
  - Created `src/utils/routinePersistence.ts` (`computeSleepDurationHours`, `computeCaffeineCutoffTime`, `shouldIgnoreDefaultOverwrite`, `isDefaultRoutineBaseline`, `normalizeSavedRoutine`, `hasValidWakeAndSleepTimes`) to handle post-midnight bedtimes cleanly and block baseline defaults from overwriting saved non-default routines unless explicitly reset.
  - Updated `src/store/useEnergyStore.ts`, `src/api/energyService.ts`, `src/store/useAuthStore.ts`, `src/services/guestMigration.ts`, `src/screens/OnboardingScreen.tsx`, `src/components/energy/RhythmSetupModal.tsx`, `src/types/energy.ts`, and `App.tsx`.
  - Added tests in `src/__tests__/routinePersistence.test.ts`.

### Phase 1 — Replan Validation, Honest Status Banners, Seed Names & Safe-Area Fixes (`5b6c9e3`)
- Added `src/utils/replanValidation.ts` + `src/__tests__/replanValidation.test.ts` validating AI replan proposals against wake/bedtime bounds (`BEFORE_WAKE`, `AFTER_BEDTIME`), task/locked-event overlaps (`OVERLAPPING_TASKS`, `LOCKED_CONFLICT`), duplicate/missing tasks, and invalid times, falling back locally when invalid.
- Updated `src/services/aiScheduler.ts` and `src/screens/ReplanScreen.tsx` with skeleton loading state, 20-second timeout + Retry button, and honest fallback banners (`No internet connection`, timeout, quota).
- Fixed seed task wording/names in `src/api/taskService.ts` and verified/repaired SQL schema alignment (`supabase/migrations/20261125000003_add_task_calendar_event_id.sql`, `20261126000000_repair_legacy_schema_drift.sql`).
  - **Note on existing Supabase data:** Any pre-existing test rows stored directly in the user's Supabase database (for example, typos entered earlier such as `Book readikg`) are user/DB rows outside app source code and should be edited or deleted in the app or Supabase Table Editor.
- Added `ModalSafeContainer` and tab-bar clearance helpers in `src/components/common/SafeArea.tsx`, opaque backgrounds and safe-area docked footers on modals and onboarding/connect screens (`ConnectScreen.tsx`, `OnboardingScreen.tsx`, `NotificationSettingsModal.tsx`, `RhythmSetupModal.tsx`, `TimetableImportModal.tsx`), and an opaque bottom shield on `CadenceTabBar.tsx`.

### Phase 2 — Native Pickers & `tabular-nums` (`9264117`)
- Installed `@react-native-community/datetimepicker` (`9.2.1` + config plugin in `app.json`).
- Added `src/utils/timePickerUtils.ts` (`validateOvernightWindow`, `validateWakeAndBedtime`, `validateTaskWindowBeforeBedtime`, `validateClassWindow`, `validateSemesterDateRange`, `formatTimeForDisplay`, `formatDateForDisplay`, `getDeviceUses24Hour`) and `src/__tests__/timePickerUtils.test.ts`.
- Built `TimeField.tsx` (`datetimepicker` clock picker respecting 12h/24h locale), `DateField.tsx` (native calendar date picker), and `DurationPicker.tsx` (`15`, `30`, `45`, `60`, `90` + `Custom` Hours/Minutes modal).
- Replaced chip grids and typed `HH:MM`/`YYYY-MM-DD` `TextInput`s across `OnboardingScreen.tsx`, `ProfileScreen.tsx`, `RhythmSetupModal.tsx`, `NewTaskScreen.tsx`, `NotificationSettingsModal.tsx`, and `TimetableImportModal.tsx`.
- Added `TABULAR_NUMS_STYLE` (`fontVariant: ['tabular-nums']`) in `src/theme/typography.ts` and removed dot-matrix fonts from times, durations, and labels.

### Phase 3 — Today Redesign, `Me` Tab Migration & Simplified Navigation (`f2ccdae`)
- Installed `react-native-svg` (`15.16.0`) and `lucide-react-native` (`^1.82.0`).
- Created `src/utils/todaySummary.ts` + `src/__tests__/todaySummary.test.ts` and `src/components/energy/EnergyWhySheet.tsx` (live circadian curve + plain explanation modal).
- Redesigned `src/screens/TodayScreen.tsx`: greeting & date header, theme & notification buttons, single `"Up next"` / `"In progress"` hero card with Start/Move/Pause/Done actions, one-line energy hint with `"Why?"` curve sheet, `"Later today"` chronological list, and empty state (`"Nothing planned yet. Add your first task."`).
- Replaced bottom tabs in `src/navigation/CadenceTabBar.tsx` with `Today`, centered round `+`, `Week`, and `Me` using Lucide icons and visible text labels.
- Consolidated `"My rhythm"` (directly editable `TimeField`s for wake, bed, best focus, low energy, second boost, caffeine cutoff, wind-down) and `"Connections"` (Sleep, HRV, Resting HR + Sync/Timetable/Notifications) into `src/screens/ProfileScreen.tsx` (`Me`).
- Added initial `src/screens/WeekScreen.tsx`, updated `App.tsx`, and deleted retired complex screens/components (`src/screens/TasksScreen.tsx`, `src/screens/EnergyStatusScreen.tsx`, `src/screens/CircadianRhythmScreen.tsx`, `src/components/tasks/TaskCoverFlow3D.tsx`).

### Phase 4 — Plain-Language Copy Across Client & AI (`4a6a220`)
- Replaced technical/jargon terms (`chronobiology`, `slump`, `melatonin`, `biometrics`, `rebalance`, `overdue` user-facing text) and exclamation marks with calm plain English (`Best focus time`, `Low-energy time`, `Second boost`, `How draining is it? Light / Medium / Heavy`, `Suggested time`, `Reschedule my day`, `Build my schedule`) across `OnboardingScreen.tsx`, `NewTaskScreen.tsx`, `ReplanScreen.tsx`, `RhythmSetupModal.tsx`, `NotificationSettingsModal.tsx`, `CadenceAISheet.tsx`, `AuthScreen.tsx`, `src/constants/notificationCopy.ts`, `src/engine/circadianEngine.ts`, `src/services/aiScheduler.ts`, `src/services/notificationScheduler.ts`, `src/utils/replanValidation.ts`, and `supabase/functions/ai-schedule/index.ts`.
- **Edge Function note:** `supabase/functions/ai-schedule/index.ts` was updated locally in git; run `npx supabase functions deploy ai-schedule` when ready to push the updated plain-language AI prompt text to your live Supabase Edge Function.

### Phase 5 — Simplified Add/Edit Task, Repeat Rules & Unified Undo (`0afa1ed`)
- Rewrote `src/screens/NewTaskScreen.tsx`:
  - Core surface limited to `"What needs doing?"`, `<DurationPicker>`, one clear `"Best time: today/tomorrow HH:MM"` suggestion (`"Use this time"` / `"Pick a time"`), primary CTA (`"Add task"` / `"Save"`), `"Save without a time"`, and `"Delete"` when editing.
  - Collapsed `"More options"` disclosure holding notes, category, priority, `"How draining is it?"`, project, labels, and repeat rule (`None`, `Daily`, `Weekdays`, `Weekly`).
- Extended `src/types/task.ts` (`TaskRepeatRule`) and `src/utils/taskEditing.ts` (`repeatRule`). Kept `repeatRule` in local task state/storage in `src/api/taskService.ts` rather than altering the remote Postgres schema to avoid breaking existing Supabase inserts/updates on `tasks`.
- Added `src/utils/taskUndo.ts` + `src/__tests__/taskUndo.test.ts` and updated `src/store/useTaskStore.ts`, `src/store/useFocusStore.ts`, `src/screens/ReplanScreen.tsx`, and `src/components/common/UndoDeleteSnackbar.tsx` to support 5-second Undo for `delete`, `complete` (`Done`), and `move` (manual time change / Replan Apply).

### Phase 6 — 7-Day Week View (`c0596be`)
- Created `src/utils/weekSchedule.ts` (`buildWeekDaysSummary`, `formatPlannedTasksCount`, `doesRepeatApplyToDate`) and `src/__tests__/weekSchedule.test.ts`.
- Built `src/screens/WeekScreen.tsx` with scrollable 7-day selector pills (`Today` + next 6 days), selected-day planned task count, `"Import timetable"` opening `TimetableImportModal`, chronological task + `"Class"` list (honoring `repeatRule` occurrences and timetable exceptions/location, with tap-to-skip-day confirmation for classes, checkbox completion with undo, and tap-to-edit for tasks), plus loading/error/retry and empty states.

### Phase 7 — Visual Polish, WCAG AA Contrast, Accessibility, First-Run Guide & Feedback (`5e11ebc`)
- Created `src/theme/tokens.ts` (`SPACING`, `RADIUS`, `TYPE_SCALE`, `TOUCH_TARGET`, `relativeLuminance`, `contrastRatio`) and `src/__tests__/accessibilityContrast.test.ts`.
- Updated `src/theme/colors.ts`:
  - Added `onPrimaryOlive` (`#111214` in `MoonlightTheme`, `#FFFFFF` in `DaylightTheme`) and `error` (`#FCA5A5` in Dark, `#B91C1C` in Light).
  - Adjusted Daylight `primaryOlive` (`#4A752E`), `secondaryText` (`#525C4D`), and `border` (`#D9D4C7`) and Moonlight `secondaryText` (`#A5ABA2`) so every text/surface, accent link, `onPrimaryOlive` button, `error`, and tint pair verifies `>= 4.5:1` contrast mathematically in `accessibilityContrast.test.ts`.
  - Replaced cyan `indicators.peak` (`#2AD4F0` / `#1E9BB0`) with the botanical green primary accent.
- Replaced hardcoded button inks (`#0A0B0D`, `#0D130C`, `#111214`) and stray `#38BDF8` / `#3B82F6` literals across active UI screens/components, `taskService.ts`, `useTaskStore.ts`, and `circadianEngine.ts`.
- Added 3-tip skippable First-Run Guide on `TodayScreen.tsx` persisted via `STORAGE_KEYS.hasSeenFirstRunGuide` (`src/utils/storage.ts`), plus pull-to-refresh & loading/error Retry states on `TodayScreen`.
- Added `src/config/appInfo.ts` and `"About and feedback"` (`"Send feedback"` `mailto:` button with safe Alert fallback + visible `"App version"` row via `Constants.expoConfig?.version`) inside `src/screens/ProfileScreen.tsx`.
- Standardized primary interactive controls to `>= 48dp` targets and added `accessibilityRole`/`accessibilityLabel`/`accessibilityState` attributes and wrapping at large font sizes.

---

## Skipped / Deferred Stretch Items

All 4 Stretch items from the prompt were evaluated and deferred after completing Phases 0–7:
1. **Home-screen Android widget:** Requires adding an Android `AppWidgetProvider` native target/config plugin and prebuild configuration outside current pure-JS/CNG scope.
2. **Quick add one-line parser** (e.g. `"Gym 6pm 90 min"`): Deferred to preserve the clean native-picker + 2-tap `NewTaskScreen` flow until real-device testing validates the core loop.
3. **Inbox section for unscheduled tasks:** Unscheduled tasks are preserved (`Save without a time`), and the first unscheduled task surfaces automatically on `Today` when no timed tasks remain; a dedicated Inbox list was deferred to keep `Today` and `Week` uncluttered.
4. **Evening review prompt:** Deferred until core daily completion & undo flows are validated on device.

---

## Known Tooling / Environment Notes & Required Rebuild

1. **Fresh standalone Android APK build (`--profile preview`):** Because `@react-native-community/datetimepicker` and `react-native-svg` add native Android modules (`Phase 2` and `Phase 3`), older APKs will not contain those native views. For an APK that works standalone on your phone without running Metro (`npx expo start`), run:
   ```bash
   npx eas-cli@latest build --profile preview --platform android
   ```
   (Only use `--profile development` when actively debugging against `npx expo start --dev-client` on the same Wi-Fi network.)
2. **Android startup white-screen hardening (post-Phase 7):** Added fallback initial `Metrics` in `SafeAreaProvider` (`src/components/common/SafeArea.tsx`), moved `ErrorBoundary` outside `SafeAreaProvider`/`GestureHandlerRootView` with a pure `<View>` recovery UI, imported `react-native-gesture-handler` at the top of `index.ts`, removed unused `BottomSheetModalProvider` from `App.tsx`, added `fontError` + 4.5s boot safety timeout in `App.tsx`, set `app.json` `"backgroundColor": "#161C14"`, and read app version directly from `app.json` in `ProfileScreen.tsx`.
3. **`npx expo-doctor` status:** Reported `19/20` checks passed, with 1 check warning on pre-existing SDK 58 minor/patch drift across `expo` (`58.0.26` vs `~58.1.0`), `expo-auth-session` (`58.0.19` vs `~58.0.20`), `expo-crypto` (`58.0.8` vs `~58.0.9`), `expo-dev-client` (`58.0.21` vs `~58.0.22`), and `expo-notifications` (`58.1.9` vs `~58.1.10`). Existing dependencies were left at their tested build versions during Phases 0–7.
4. **Local Edge Function edit:** Redeploy `ai-schedule` if you want your hosted Supabase Edge Function to use the Phase 4 plain-language prompt updates.
