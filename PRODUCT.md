# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users
One person juggling fixed commitments and flexible work: university students fitting study around class timetables and exam weeks, and knowledge professionals protecting focus time around meetings. Both audiences are equally primary. The job: get today's tasks done at times their energy can actually support, without re-planning by hand when the day changes.

## Product Purpose
Cadence is a circadian-rhythm daily planner. It models the user's energy across the day (wake time, sleep, HRV via Health Connect) and places tasks around calendar events and imported timetables. Success is a plan that stays usable all day, not a perfect plan at 8am.

## Positioning
Cadence adapts to the day as it happens: bad sleep, overruns, and new events trigger a replan instead of leaving a broken schedule. Energy-aware placement is the mechanism; continuous replanning is the promise.

## Operating Context
- Used on an Android phone in portrait, glanced at many times a day; notifications prompt task starts.
- Inputs: Health Connect (sleep, heart rate, HRV), on-device calendar via expo-calendar (read, optional write-back), timetable import from photo/document, manual tasks.
- Flows: Today/home timeline, 7-day Week view, new task, replan, focus sessions, Ask Cadence AI sheet, connect sources, auth.

## Capabilities and Constraints
- Guest mode is first-class and fully offline; local data migrates to an account on sign-in.
- AI scheduling (Gemini via Supabase Edge Function) only for signed-in users; otherwise the deterministic circadian engine runs. Never fake or imply AI output from the offline engine.
- Biometric/calendar raw payloads are stripped before reaching AI; AI keys never live in the client.
- Health Connect, device calendar, and notifications require a dev/standalone build, not Expo Go.
- Android is primary; iOS config exists but is not a target.
- Open: `app.json` display name still reads "Lifestack" — product name is Cadence.

## Brand Commitments
- Name: Cadence (`lifestack` is a legacy package/slug, never user-facing).
- Fonts already committed in code: Urbanist + Doto (recorded here as an existing commitment, not a new direction).

## Evidence on Hand
- Marketing site in `website/` (home, for-students, for-professionals, how-it-works, blog).
- No real testimonials, user counts, or study results yet (`SocialProofPlaceholder` is a placeholder) — do not fabricate any.

## Product Principles
1. The plan bends, the user doesn't: replanning should be one tap and feel normal, not like failure.
2. Honest intelligence: label what is AI vs. deterministic; never overstate biometric insight.
3. Works without an account: every core flow must function as a guest, offline.
4. Glanceable first: the next right thing should be readable in a second on a phone.
5. Private by default: health data stays on device unless the user signs in, and AI sees only derived summaries.

## Accessibility & Inclusion
Color contrast is enforced by `src/__tests__/accessibilityContrast.test.ts`; keep it passing. No further product-specific standard established.
