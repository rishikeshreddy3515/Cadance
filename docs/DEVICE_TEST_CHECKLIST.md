# Cadence v2 — Android Device Test Checklist

## Before You Test: Build a Standalone Preview APK

Phases 2 and 3 added native Android dependencies (`@react-native-community/datetimepicker` and `react-native-svg`).

- **Recommended (standalone APK — works without keeping a laptop/Metro server running):**
  ```bash
  npx eas-cli@latest build --profile preview --platform android
  ```
- **Only if developing with Metro live reload** (requires keeping `npx expo start --dev-client` running on your PC on the same Wi-Fi):
  ```bash
  npx eas-cli@latest build --profile development --platform android
  ```

---

## First 5 Quick Checks (Smoke Test)

1. **Midnight wake/bedtime persistence (`08:00` / `00:30`):**
   - Open `Me` -> `"My rhythm"`, set Wake to `08:00` (`8:00 AM`) and Bedtime to `00:30` (`12:30 AM`).
   - Switch tabs (`Today`, `Week`, `Me`), force-close and reopen the app -> verify `08:00` and `00:30` stay saved and do not snap back to `06:30` / `22:30`.
2. **2-tap task add + native pickers:**
   - Tap the center `+` button -> type `"Review draft"` -> optionally tap a duration (`30m`) or `Custom` -> check the suggested `"Best time"` card -> tap `"Add task"`.
   - Tap `"Pick a time"` once to confirm the Android native calendar picker (`Date`) and native clock picker (`Time`) open and respect your phone's 12h/24h setting.
3. **Today screen Start / Done / 5-second Undo:**
   - On `Today`, confirm you see a single `"Up next"` card (not cluttered rings/rulers).
   - Tap `"Start"` -> confirm the card enters `"In progress"` with a live countdown -> tap `"Done"` -> confirm the bottom `"Undo"` snackbar appears and tapping `"Undo"` restores the task.
4. **7-day Week view + Timetable import:**
   - Open `Week` -> tap `"Import timetable"`, load a class CSV/schedule -> return to `Week`, switch between the 7 day pills, confirm classes show a `"Class"` tag sorted chronologically with your tasks, and tap a class to confirm `"Skip this day"` works.
5. **Dark / Light theme + Largest Font Size:**
   - Toggle Dark/Light mode via the top-right moon/sun button on `Today` or `Me`.
   - Enable largest system font size in Android `Settings -> Display -> Display size and text -> Font size` -> check `Today`, `Week`, `Me`, and `Add task` for readable contrast and zero text cutoff or tab-bar overlap.

---

## Full End-to-End Checklist (Phases 0–7)

### Phase 0 — Wake/Bedtime & Auth Sync Stability
- [ ] Onboarding with Wake `08:00` and Bed `00:30` calculates ~7.5h sleep and afternoon/evening windows without wraparound errors.
- [ ] Re-syncing or reopening the app after signing in (or staying local guest) preserves custom wake/bed/focus/slump/second-boost/caffeine times.

### Phase 1 — Error Handling, Replan Validation & Safe Areas
- [ ] Turn on Airplane Mode -> open `Move` / `Replan` or long-press `Me` (`Ask Cadence`) -> verify clear offline message (not an uncaught crash or fake success).
- [ ] While online, test `Replan` -> verify loading skeleton appears, any 20s stall shows `"Retry"`, and invalid AI times do not pass onto your schedule.
- [ ] Check `Onboarding`, `Connect sources`, `Notification settings`, `Rhythm setup`, and `Timetable import` modals against Android gesture navigation bar and status bar for overlap or clipped buttons.

### Phase 2 — Native Clock, Date & Duration Pickers
- [ ] No typed `HH:MM` or `YYYY-MM-DD` text boxes remain anywhere (`Onboarding`, `Me`, `Add task`, `Notifications`, `Timetable import`).
- [ ] `DurationPicker` presets (`15m`, `30m`, `45m`, `60m`, `90m`) and `Custom` (Hours + Minutes scrollable picker) select accurately.
- [ ] Times stay aligned vertically without jumping widths (`tabular-nums`).

### Phase 3 — Today Screen, `Me` Tab & Tab Bar
- [ ] Bottom bar shows only `Today`, centered `+`, `Week`, and `Me` (no emojis, clear text labels, visible contrast in both Dark and Light modes).
- [ ] `Today`: Greeting + date + theme/bell icons at top; single hero card (`Up next` or `In progress`); one-line energy hint with `"Why?"` opening the energy curve sheet; `"Later today"` chronological list below.
- [ ] `Me`: Holds `"My rhythm"` (`TimeField` pickers) and `"Connections"` (`Sleep`, `HRV`, `Resting HR` + `Sync`, `Manage connections`, `Import timetable`, `Notifications and quiet hours`).

### Phase 4 — Plain-Language Copy
- [ ] No technical terms (`chronobiology`, `slump`, `melatonin`, `biometrics`, `rebalance`) or guilt wording (`overdue` warnings) or exclamation marks appear in visible UI screens/alerts.
- [ ] Note category/energy labels show `Focus`, `Creative`, `Learning`, `Exercise`, `Recovery`, `Meals`, `Admin`, `Personal` and `How draining is it? Light / Medium / Heavy`.

### Phase 5 — Add/Edit Task, Repeat Rules & Undo
- [ ] Editing an existing scheduled task shows `Save`, `Save without a time`, and `Delete`.
- [ ] Expanding `"More options"` reveals notes, category, priority, energy demand, project, labels, and repeat (`None`, `Daily`, `Weekdays`, `Weekly`).
- [ ] `Delete`, marking `Done`, moving a task time in Edit, and applying `Replan` each show a 5-second `"Undo"` bar above the tab bar and cleanly revert on tap.
- [ ] Repeating task (`Weekdays` / `Daily` / `Weekly`) projects onto matching days in the `Week` view.

### Phase 6 — 7-Day Week View
- [ ] Header shows `"Import timetable"` button and day switcher covers Today + next 6 days.
- [ ] Selecting each day updates `"X tasks planned"` (or `"No tasks planned"`), shows empty state if none, and supports pull-to-refresh.
- [ ] Tasks open Edit on tap; checkbox marks task done cleanly with Undo; classes display `"Class"` badge + optional room/location and prompt to skip a single date on tap.

### Phase 7 — First-Run Guide, Accessibility, Feedback & Version
- [ ] Fresh install / cleared storage shows 3-tip First-Run Guide (`Tip 1 of 3` .. `Tip 3 of 3`) on `Today` with `"Skip"` and `"Next"` / `"Got it"`; stays dismissed after relaunch.
- [ ] `Me` -> `"About and feedback"` shows `"Send feedback"` (opens email app or shows feedback address if no mail client exists) and `"App version"` (`1.0.0`).
- [ ] TalkBack navigation reads meaningful labels for every button, tab, checkbox, and radio option (`Add task`, `Start ...`, `Mark ... done`, `Why is my energy like this?`).
