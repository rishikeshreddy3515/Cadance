# Cadence — Manual Device Test Script (Android Development Build)

Run these tests end to end on a physical Android device running the **Cadence development build** (`npx expo run:android` or `npx eas-cli build --profile development --platform android`). All items below remain **`NOT TESTED` on hardware** until executed on device after Supabase deployment.

---

## Pre-Test Setup Checklist

1. Remote Supabase migrations (`supabase/migrations/`) pushed via `npx --yes supabase db push --remote`.
2. `GEMINI_API_KEY` configured in Supabase secrets and Edge Functions `ai-schedule` and `parse-timetable` deployed.
3. Development build APK installed on Android phone (`adb devices` connected or APK downloaded from EAS).
4. Start Metro dev server with `npx expo start --dev-client` (or launch preview APK if testing standalone release bundle).

---

## 1. Auth, Onboarding & Guest Migration
- **Action:** Launch offline as Guest -> create 2 tasks -> configure routine in Onboarding/Profile -> open Auth -> sign in with verified Email or Google account -> pull/refresh Today & Tasks.
- **Expected Result:** Local guest tasks migrate to the authenticated user without duplicates or cross-user leakage; Google Sign-In asks ONLY for basic profile/email permissions (no Google Calendar OAuth scope).

## 2. Edit Task, Conflict Warning, Duplicate & 5s Undo Delete
- **Action:**
  1. Open **Tasks**, long-press a scheduled task (or tap it -> **Edit**) and modify title, notes, duration, energy level, project/label, date, and time to overlap an existing block -> save.
  2. Tap **Duplicate** on a task.
  3. Tap **Delete**, then tap **Undo** within 5 seconds on the bottom snackbar.
  4. Delete another task and wait > 5 seconds without tapping Undo.
- **Expected Result:** Overlap warning appears cleanly before saving; edits persist on reload & move the Timeline card; Duplicate creates an independent copy without `"Copy Copy"`; Undo restores both task and calendar event; expired delete removes permanently.

## 3. On-Device Calendar (`expo-calendar`) Two-Way Opt-In Sync
- **Action:**
  1. Open **Connect** (`Profile -> Connections` or Today `H/G` pill) -> tap **Connect Device Calendar**.
  2. Test declining once (verify rationale), blocking permission via Android Settings (verify **"Open Settings"** button), then granting Calendar permission.
  3. Inspect Today/Timeline for existing phone calendar events (including multi-day & all-day events).
  4. Toggle **"Add my Cadence tasks to my calendar"** ON, choose a writable device calendar, create/edit a scheduled task in Cadence, run Sync Now twice, then delete the task.
- **Expected Result:** Device events display accurately on Cadence Timeline; the Cadence task appears once in your chosen phone calendar; repeated syncs do NOT re-import Cadence-created events as duplicates (`[cadence-managed]` marker); deleting the task removes the managed OS calendar event cleanly; deleting an event externally does not crash.

## 4. Health Connect (Read-Only) & Disconnect/Delete
- **Action:**
  1. Open **Connect -> Health Connect**: check status banner (on Android 13 without Health Connect app installed, verify Play Store install CTA shows cleanly).
  2. Grant Sleep, Heart Rate, and HRV permissions (test partial grant with Sleep only first, then full grant).
  3. Open **Energy** screen.
  4. Return to **Connect** and tap **"Disconnect and delete my health data"**.
- **Expected Result:** Energy screen shows honest badge (`Measured` when Health Connect records exist, `Unavailable` without fake numbers when empty) plus explanation banner for peak shift/ceiling (`[0.82, 1.10]` clamp). Disconnect wipes derived rows from Supabase `biometrics_daily_metrics` and resets local display to unavailable.

## 5. Timetable Import (Image, PDF & Offline Excel/CSV) & Locked Classes
- **Action:**
  1. Open **Tasks -> 📅** (or **Profile -> 📅 Import / Manage Timetable**).
  2. Import a structured `.xlsx` or `.csv` timetable -> verify instant local offline parse (`0 AI credits`), review rows, set Semester Start/End, and confirm save.
  3. Import a timetable photo/screenshot (`Pick Image` or `Camera Photo`) or multi-page `.pdf` (`< 8 MB`) -> verify AI extracted rows appear with warnings/yellow highlights on low-confidence or invalid times (`end <= start` prevented until fixed) -> edit a row -> save.
  4. Check **Today -> Up next**, **Timeline**, **New Task**, and **Replan**: try auto-slotting a task over a class time.
  5. Open a class event from Timeline/Saved Classes -> **Skip This Date**, **+15m Today Only**, and **Delete Class / Delete Series**.
- **Expected Result:** Classes appear as **locked** blocks on Up next & Timeline; tasks avoid locked class slots and warn on manual overlap; skipping one date leaves other weeks intact; single-occurrence edit only affects that date; deleting removes future blocks.

## 6. Local Notifications & Quiet Hours
- **Action:**
  1. Open **Profile -> 🔔 Notification & Quiet Hours Settings** -> grant Android notification permission.
  2. Tap **🔔 Send Test Notification (2s)**.
  3. Set Quiet Hours window covering an upcoming test task start time (e.g., current time to +1h) and check queued count -> clear/restore Quiet Hours (`22:00 – 07:00`) -> create a task starting in 12 minutes with `10m before` lead time.
  4. Toggle Task Start off or complete/delete the task, then lock screen until trigger time.
- **Expected Result:** Test notification arrives within ~2s with banner & sound; tasks inside Quiet Hours are suppressed; completing or deleting cancels queued start/overdue reminders cleanly; active task fires lead-time alert ~10m prior and opens Today on tap.

## 7. Basic Focus Session & Survival
- **Action:**
  1. Tap an incomplete task -> tap **▶ Focus** (or **▶ Focus** on Today).
  2. Observe countdown timer and swipe down Android notification shade to verify persistent ongoing notification (`Focusing: <Task>`).
  3. Background the app / turn screen off for 2 minutes, then reopen app -> tap **Pause**, wait 15 seconds, tap **Resume**.
  4. Tap **✓ Done** (and test a second session with **◐ Partly Done**).
- **Expected Result:** Elapsed/remaining countdown catches up accurately from system clock across backgrounding/kill without losing paused time; **✓ Done** marks the task completed, dismisses ongoing notification, and increments today's focus minutes & streak.
