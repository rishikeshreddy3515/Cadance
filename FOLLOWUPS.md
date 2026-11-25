# Cadence (`lifestack`) — Deferred Items & Follow-Ups

This file tracks items explicitly deferred outside the v1 personal-use build (`MASTER PROMPT 2`) so they are not lost before public Play Store launch.

---

## Deferred Work

- **Phase 8 — Play Store Readiness (Deferred):**
  - Choose final unique production Android package ID (`com.<owner>.cadence`) in [app.json](app.json) (`com.cadence.app` may already be taken on Google Play and cannot be changed after first submission). Update `HUMAN_ACTIONS.md` before first store upload.
  - Complete store branding/listing assets: custom monochrome Android notification icon (`notification-icon.png`), Adaptive Icon / Splash review, target SDK audit against current Google Play policy, store descriptions, screenshot shot list, content-rating guide, and closed-testing checklist (`PLAY_STORE_PACK.md`).
  - **In-app Account Deletion & Web Deletion Request Page:** Build authenticated Supabase Edge Function (`service_role` server-side deletion of user rows + `auth.users` deletion) + public deletion instructions route under `website/`.
  - **JSON Data Export:** Add simple user-initiated JSON export of tasks, routine, and preferences.
  - **Legal Policy Updates on `website/`:** Update Privacy Policy & Terms pages with plain disclosure of exact v1 data flows (email, tasks, routine, derived Health Connect sleep/HR/HRV summaries, on-device `expo-calendar` read/write, and non-retained Gemini timetable parsing) + owner legal review.
  - **EAS Production `.aab` Build (`eas build --profile production --platform android`)**: Deferred until owner confirmation.

## Health Connect Play Console Declaration Reference (Deferred with Phase 8)

- **Android Permissions Declared (`app.json`):**
  - `android.permission.health.READ_SLEEP` (`SleepSession`)
  - `android.permission.health.READ_HEART_RATE` (`HeartRate`)
  - `android.permission.health.READ_HEART_RATE_VARIABILITY` (`HeartRateVariabilityRmssd`)
- **Justification Text for Play Console Health Connect Declaration:**
  - *Sleep:* Reads daily sleep duration solely to derive a bounded readiness score and explain whether short sleep shifts the user's circadian morning peak and energy ceiling.
  - *Heart Rate:* Derives resting heart rate baseline over 1–7 days strictly on-device to adjust daily strain/recovery forecasts without uploading raw samples.
  - *Heart Rate Variability (RMSSD):* Derives daily RMSSD readiness summary to modulate cognitive focus capacity and explain why energy recovery is high or reduced.
  - *Privacy Note:* Only derived daily metrics (`sleep_hours`, `hrv_ms`, `resting_hr_bpm`, `readiness_score`) are synced per-user when signed in; users can wipe them anytime via "Disconnect and delete my health data".

- **Phase 6 — Android Reboot Notification Persistence Note:**
  - Cadence schedules local notifications with `expo-notifications` using inexact/default `bestEffort` OS delivery (avoiding restricted `USE_EXACT_ALARM`). Reopening Cadence automatically replans upcoming reminders on launch/resume/timezone shift; a native `BOOT_COMPLETED` BroadcastReceiver (via custom config plugin or headless task) is deferred post-v1 if notifications must survive full device reboots before app reopen.

## Observed Auth / Backend Follow-Ups (Not Modified in Feature Scope)

- Supabase Edge Functions (`ai-schedule`, future `parse-timetable`) and `profiles` triggers require `npx --yes supabase db push --remote` and live secrets set on project `sdhmyrlprkwzpnqyoanm` before online features run end to end.
- Remind operator to verify Google Sign-In works cleanly with **basic profile/email scopes only** once `calendar.readonly` scope is removed in Phase 3 (`useAuthStore.ts` / Google Cloud OAuth consent screen).
