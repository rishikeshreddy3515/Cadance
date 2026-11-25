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

## Observed Auth / Backend Follow-Ups (Not Modified in Feature Scope)

- Supabase Edge Functions (`ai-schedule`, future `parse-timetable`) and `profiles` triggers require `npx --yes supabase db push --remote` and live secrets set on project `sdhmyrlprkwzpnqyoanm` before online features run end to end.
- Remind operator to verify Google Sign-In works cleanly with **basic profile/email scopes only** once `calendar.readonly` scope is removed in Phase 3 (`useAuthStore.ts` / Google Cloud OAuth consent screen).
