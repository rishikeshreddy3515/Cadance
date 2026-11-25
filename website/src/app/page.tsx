import React from 'react';
import Link from 'next/link';
import { InteractiveHeroDemo } from '@/components/home/InteractiveHeroDemo';
import { FaqAccordion } from '@/components/home/FaqAccordion';
import { SocialProofPlaceholder } from '@/components/home/SocialProofPlaceholder';
import {
  ArrowRight,
  Sparkles,
  Zap,
  RotateCcw,
  Coffee,
  Calendar,
  ShieldCheck,
  CheckCircle2,
  GraduationCap,
  Briefcase,
  TrendingUp,
  Brain,
  Clock,
  Heart,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="flex flex-col gap-16 md:gap-24 pb-20">
      {/* 1. HERO SECTION */}
      <section className="relative pt-10 md:pt-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full text-center">
        {/* Soft atmospheric background glow */}
        <div
          className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[320px] bg-cadence-deep/15 blur-[120px] rounded-full pointer-events-none -z-10"
          aria-hidden="true"
        />

        {/* Eyebrow badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cadence-deep/10 border border-cadence-deep/30 text-xs font-semibold text-emerald-600 dark:text-cadence-deep mb-6">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Android Beta Launching First · iOS in Research</span>
        </div>

        {/* Main Hero Headline */}
        <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50 max-w-4xl mx-auto leading-[1.12]">
          Schedule your day around your{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-500 via-cadence-deep to-teal-400">
            biological energy
          </span>
          . Not just your clock.
        </h1>

        {/* Subtitle */}
        <p className="mt-6 text-lg sm:text-xl text-neutral-600 dark:text-neutral-300 max-w-2xl mx-auto leading-relaxed">
          Cadence reads your wake time and chronotype, estimates your daily focus peaks and afternoon dips, and places deep work where your brain is sharpest. Works 100% without a wearable.
        </p>

        {/* CTA Buttons */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/waitlist"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow-lg shadow-cadence-deep/20 transition-all hover:scale-[1.02] active:scale-95"
          >
            <span>Get Android Beta Access</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/how-it-works"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-base font-semibold text-neutral-700 dark:text-neutral-200 dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <span>Explore The Science</span>
          </Link>
        </div>

        {/* Interactive Hero Simulator */}
        <div id="interactive-demo" className="mt-12 md:mt-16">
          <InteractiveHeroDemo />
        </div>
      </section>

      {/* 2. HOW IT WORKS IN 3 STEPS */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-12 md:mb-16">
          <span className="text-xs uppercase tracking-widest font-bold text-cadence-deep">
            Three Simple Steps
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50 mt-2">
            How Cadence structures your day
          </h2>
          <p className="text-base text-neutral-600 dark:text-neutral-400 mt-3">
            No complicated sensor calibrations. Just pure chronobiology aligned with your real schedule.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {/* Step 1 */}
          <div className="p-7 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-cadence-deep/15 text-cadence-deep border border-cadence-deep/30 flex items-center justify-center font-doto font-bold text-lg mb-5">
                01
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">
                Set your baseline routine
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Tell Cadence your usual wake time, wind-down goal, and natural chronotype (Morning Lark, Steady Balancer, or Night Owl). It takes under 30 seconds.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t dark:border-neutral-800 border-neutral-100 text-xs text-neutral-500 font-mono">
              Anchor: Wake time + Chronotype
            </div>
          </div>

          {/* Step 2 */}
          <div className="p-7 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-cadence-learning/15 text-cadence-learning border border-cadence-learning/30 flex items-center justify-center font-doto font-bold text-lg mb-5">
                02
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">
                Predict peaks & recovery dips
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Cadence plots your estimated 24-hour alertness curve. You clearly see your peak focus hours, your afternoon dip, and your personalized caffeine cutoff.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t dark:border-neutral-800 border-neutral-100 text-xs text-neutral-500 font-mono">
              Output: Daily Circadian Map
            </div>
          </div>

          {/* Step 3 */}
          <div className="p-7 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border flex flex-col justify-between">
            <div>
              <div className="w-12 h-12 rounded-2xl bg-cadence-creative/15 text-cadence-creative border border-cadence-creative/30 flex items-center justify-center font-doto font-bold text-lg mb-5">
                03
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">
                Bio-adaptive task placement
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Tasks slide into compatible energy slots: complex tasks in peak focus, low-effort admin in the dip. When a meeting runs long, 1-tap replan cascades your day.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t dark:border-neutral-800 border-neutral-100 text-xs text-neutral-500 font-mono">
              Result: Zero-Guilt Execution
            </div>
          </div>
        </div>
      </section>

      {/* 3. HONEST POSITIONING: WORKS WITHOUT A WEARABLE */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="rounded-3xl p-8 sm:p-12 border dark:border-neutral-800 border-neutral-200 dark:bg-moonlight-surface bg-daylight-surface relative overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 text-cadence-deep text-xs font-semibold uppercase tracking-wider border border-emerald-500/20">
                <ShieldCheck className="w-4 h-4" />
                <span>Honest Science, Zero Gimmicks</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-neutral-900 dark:text-neutral-50">
                You do not need a $300 wearable to master your focus.
              </h2>
              <p className="text-base text-neutral-600 dark:text-neutral-300 leading-relaxed">
                Most calendar tools treat you like an assembly line machine with equal energy from 9 AM to 5 PM. Other wellness apps demand expensive rings or smartwatches to tell you that you feel tired at 2:30 PM.
              </p>
              <p className="text-base text-neutral-600 dark:text-neutral-300 leading-relaxed">
                Cadence relies on established chronobiology models. Your central circadian oscillator is set by sleep-wake cycles and daylight timing. We estimate your rhythm from your routine alone. Wearable data is 100% optional.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
                  <CheckCircle2 className="w-4 h-4 text-cadence-deep shrink-0" />
                  <span>No proprietary wristband or ring required</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
                  <CheckCircle2 className="w-4 h-4 text-cadence-deep shrink-0" />
                  <span>Predicts peak focus windows algorithmically</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
                  <CheckCircle2 className="w-4 h-4 text-cadence-deep shrink-0" />
                  <span>Optional Health Connect sync if you want it</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200">
                  <CheckCircle2 className="w-4 h-4 text-cadence-deep shrink-0" />
                  <span>Transparent mathematical estimates</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 dark:bg-moonlight-surfaceMuted bg-daylight-surfaceMuted p-6 rounded-2xl border dark:border-neutral-800 border-neutral-200 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                Conventional Calendar vs. Cadence Flow
              </h3>
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs">
                  <span className="font-bold text-red-600 dark:text-red-400 block mb-1">
                    Standard Time Blocking:
                  </span>
                  <span className="text-neutral-700 dark:text-neutral-300">
                    Schedules 90 minutes of complex financial modeling during your natural 2:30 PM biological dip. Result: Brain fog, procrastination, guilt.
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                  <span className="font-bold text-emerald-600 dark:text-cadence-deep block mb-1">
                    Cadence Circadian Flow:
                  </span>
                  <span className="text-neutral-700 dark:text-neutral-300">
                    Places financial modeling in your 9:30 AM morning surge. Puts email and receipt filing in your 2:30 PM dip. Result: Deep focus, effortless flow.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. WHO IT'S FOR (WITH CONCRETE EXAMPLE DAYS) */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-xs uppercase tracking-widest font-bold text-cadence-deep">
            Built For Real Demands
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50 mt-2">
            Tailored for people with demanding days
          </h2>
          <p className="text-base text-neutral-600 dark:text-neutral-400 mt-2">
            Explore how Cadence creates high-leverage days for different lifestyles.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 1: Students */}
          <div className="rounded-3xl p-6 dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-cadence-learning/15 border border-cadence-learning/30 flex items-center justify-center text-cadence-learning mb-4">
                <GraduationCap className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
                For Students & Researchers
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-2 leading-relaxed">
                Struggling with exam cramming and late-night exhaustion. Cadence helps you study when your retention is highest.
              </p>

              {/* Concrete Day Example */}
              <div className="mt-5 space-y-2 dark:bg-neutral-900/60 bg-neutral-100/70 p-3.5 rounded-xl text-xs">
                <span className="font-semibold text-cadence-learning block">Example Exam Day:</span>
                <div className="flex justify-between py-1 border-b dark:border-neutral-800 border-neutral-200">
                  <span className="text-neutral-500">09:00 - 11:30</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Organic Chemistry Peak Recall</span>
                </div>
                <div className="flex justify-between py-1 border-b dark:border-neutral-800 border-neutral-200">
                  <span className="text-neutral-500">14:00 - 15:30</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Slide Organization & Notes (Dip)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-neutral-500">17:00 - 18:30</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Group Study & Practice Problems</span>
                </div>
              </div>
            </div>

            <Link
              href="/for-students"
              className="mt-6 inline-flex items-center gap-1.5 text-xs font-bold text-cadence-learning hover:underline"
            >
              <span>Explore Student Scheduling</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Card 2: Working Professionals */}
          <div className="rounded-3xl p-6 dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-cadence-deep/15 border border-cadence-deep/30 flex items-center justify-center text-cadence-deep mb-4">
                <Briefcase className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
                For Knowledge Professionals
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-2 leading-relaxed">
                Juggling back-to-back Zoom calls, Slack alerts, and complex problem-solving. Cadence protects your cognitive bandwidth.
              </p>

              {/* Concrete Day Example */}
              <div className="mt-5 space-y-2 dark:bg-neutral-900/60 bg-neutral-100/70 p-3.5 rounded-xl text-xs">
                <span className="font-semibold text-cadence-deep block">Example Workday:</span>
                <div className="flex justify-between py-1 border-b dark:border-neutral-800 border-neutral-200">
                  <span className="text-neutral-500">09:30 - 12:00</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Core Code / Architecture Peak</span>
                </div>
                <div className="flex justify-between py-1 border-b dark:border-neutral-800 border-neutral-200">
                  <span className="text-neutral-500">13:30 - 15:00</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Slack, Email Backlog & Tickets (Dip)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-neutral-500">16:00 - 17:30</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Team Standup & Review Sync</span>
                </div>
              </div>
            </div>

            <Link
              href="/for-professionals"
              className="mt-6 inline-flex items-center gap-1.5 text-xs font-bold text-cadence-deep hover:underline"
            >
              <span>Explore Professional Workflows</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Card 3: Business Owners & Founders */}
          <div className="rounded-3xl p-6 dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-cadence-creative/15 border border-cadence-creative/30 flex items-center justify-center text-cadence-creative mb-4">
                <TrendingUp className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
                For Founders & Business Owners
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-2 leading-relaxed">
                Wearing 10 hats daily. High-stakes capital allocation and leadership decisions reserved for mental high tide.
              </p>

              {/* Concrete Day Example */}
              <div className="mt-5 space-y-2 dark:bg-neutral-900/60 bg-neutral-100/70 p-3.5 rounded-xl text-xs">
                <span className="font-semibold text-cadence-creative block">Example Founder Day:</span>
                <div className="flex justify-between py-1 border-b dark:border-neutral-800 border-neutral-200">
                  <span className="text-neutral-500">08:30 - 11:00</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Pitch Strategy & Product Vision</span>
                </div>
                <div className="flex justify-between py-1 border-b dark:border-neutral-800 border-neutral-200">
                  <span className="text-neutral-500">14:00 - 15:30</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">Vendor Invoices & Admin (Dip)</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-neutral-500">16:30 - 18:00</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">1-on-1 Mentorship & Hiring Interviews</span>
                </div>
              </div>
            </div>

            <Link
              href="/waitlist"
              className="mt-6 inline-flex items-center gap-1.5 text-xs font-bold text-cadence-creative hover:underline"
            >
              <span>Join Founder Beta</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* 5. FEATURE HIGHLIGHTS GRID */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-xs uppercase tracking-widest font-bold text-cadence-deep">
            Engineered For Focus
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50 mt-2">
            Every feature works with your biology
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
            <Zap className="w-6 h-6 text-cadence-deep mb-3" />
            <h3 className="font-bold text-lg text-neutral-900 dark:text-neutral-100">
              Circadian Task Alignment
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
              Tag any task as Deep Work, Admin, or Collaborative. Cadence maps it automatically to the optimal energy window.
            </p>
          </div>

          <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
            <RotateCcw className="w-6 h-6 text-cadence-learning mb-3" />
            <h3 className="font-bold text-lg text-neutral-900 dark:text-neutral-100">
              1-Tap Adaptive Replan
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
              When an urgent call blows up your morning, tap Replan. Remaining tasks cascade smoothly into compatible slots without panic.
            </p>
          </div>

          <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
            <Coffee className="w-6 h-6 text-cadence-meals mb-3" />
            <h3 className="font-bold text-lg text-neutral-900 dark:text-neutral-100">
              Caffeine Cutoff Guidance
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
              Adenosine-clearing coffee can stay in your system for up to 10 hours. Cadence highlights your cutoff rule-of-thumb to preserve sleep architecture.
            </p>
          </div>

          <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
            <Calendar className="w-6 h-6 text-cadence-creative mb-3" />
            <h3 className="font-bold text-lg text-neutral-900 dark:text-neutral-100">
              Calendar Co-existence
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
              Integrates with Google Calendar. External appointments stay locked in place, while Cadence fluidly schedules flexible tasks around them.
            </p>
          </div>

          <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
            <Brain className="w-6 h-6 text-cadence-admin mb-3" />
            <h3 className="font-bold text-lg text-neutral-900 dark:text-neutral-100">
              Moonlight & Daylight Modes
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
              Designed with a soothing deep-forest Moonlight palette for nighttime wind-down and crisp Daylight for morning clarity.
            </p>
          </div>

          <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
            <ShieldCheck className="w-6 h-6 text-cadence-recovery mb-3" />
            <h3 className="font-bold text-lg text-neutral-900 dark:text-neutral-100">
              Privacy-First & Zero Trackers
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
              Your sleep habits and schedule are strictly personal. No third-party ad pixels, no tracking cookies, and no sale of your behavioral data.
            </p>
          </div>
        </div>
      </section>

      {/* 6. SOCIAL PROOF PLACEHOLDER */}
      <SocialProofPlaceholder />

      {/* 7. FAQ ACCORDION */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="text-xs uppercase tracking-widest font-bold text-cadence-deep">
            Got Questions?
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50 mt-2">
            Frequently Asked Questions
          </h2>
          <p className="text-base text-neutral-600 dark:text-neutral-400 mt-2">
            Honest answers about how Cadence works, what it does, and what it doesn’t do.
          </p>
        </div>

        <FaqAccordion />
      </section>

      {/* 8. FINAL CTA BANNER */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="rounded-3xl p-8 sm:p-14 dark:bg-gradient-to-b dark:from-moonlight-surface dark:to-moonlight-surfaceMuted bg-gradient-to-b from-white to-daylight-surfaceMuted border dark:border-moonlight-border border-daylight-border text-center relative overflow-hidden shadow-xl">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cadence-deep/15 text-cadence-deep text-xs font-bold uppercase tracking-wider">
              Android Beta Waitlist Open
            </div>
            <h2 className="text-3xl sm:text-5xl font-extrabold text-neutral-900 dark:text-neutral-50 tracking-tight">
              Ready to stop forcing deep work during your 2 PM dip?
            </h2>
            <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-300">
              Join the Android beta cohort today. Experience a calendar that respects your biological energy.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/waitlist"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow-md transition-all hover:scale-105 active:scale-95"
              >
                <span>Claim Your Beta Access</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Free during beta · No credit card required · Works without a wearable
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

