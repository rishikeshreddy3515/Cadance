---
version: 1
slug: "src-screens-todayscreen-tsx"
primary_target: "src/screens/TodayScreen.tsx"
related_targets: ["src/screens/WeekScreen.tsx","src/screens/NewTaskScreen.tsx","src/screens/ProfileScreen.tsx","src/components/focus/FocusSessionModal.tsx","src/navigation/CadenceTabBar.tsx"]
---

# Core app screens (Today, Week, New Task, Me, Focus)

Mode: Operate. Android phone, portrait, glanced at many times a day. Code-led (no image generation).

Audience and job: students and professionals fitting flexible tasks around fixed classes and meetings; see the next right thing and act in a second, replan without friction.

Constraints: native Android controls (system Back, Material time picker), 48dp targets, dark and light themes both first-class, contrast test must pass, Urbanist + Doto only.

Pass 2 (not in this surface yet): Notifications, Auth, Onboarding, Connect, Replan, AI sheet, timetable import.

## Direction contract

THESIS: The day's energy is the colour. The screen's warm glow is the user's current circadian phase (ember at peak, amber at slump, deep blue at rest), refusing the category default of a neutral list with one brand accent.

OWN-WORLD: Warm near-black ground (#120F0E) with tonal brown surfaces; peach #F2A07B to ember #E8622C as the action gradient; rest blue #2A4BD7 to #6FA8FF. Pill buttons and chips, 24-28 radius cards with hairline warm borders, a single frosted glass tab bar floating above content. Urbanist with Light/Bold weight-mixed headlines; Doto only for live timer digits.

STORY: The user opens Today, reads one sentence telling them how many tasks remain and when their best focus is, sees what is up next, and starts or moves it. Week shows load per day as rings. New Task suggests the best time. Focus shows a ring timer.

FIRST VIEWPORT: Today: date and bell at top; under them a phase-tinted glow behind a large weight-mixed greeting sentence (task count and next focus time in bold); a compact energy wave strip with a "Why?" link; the Up next card with a filled peach Start pill and a tonal Move pill; Later today rows below; the floating glass tab bar with the gradient + button at the bottom.

FORM: seed: none (pinned) — user chose "Blend 1 + 3 (Recommended)": "Dark warm base, peach-to-orange gradient accent, glass pills, big sentence greeting, ring dials, floating glass tab bar."

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
