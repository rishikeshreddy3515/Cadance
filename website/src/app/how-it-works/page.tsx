import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Compass,
  Activity,
  Layers,
  RotateCcw,
  Calendar,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Zap,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'How It Works — Algorithmic Circadian Scheduling',
  description:
    'Discover how Cadence takes your wake time and chronotype, calculates your personal energy curve, and arranges your day for peak focus.',
};

export default function HowItWorksPage() {
  const steps = [
    {
      num: '01',
      title: 'Establish Your Chrono-Baseline',
      subtitle: 'A 30-second setup, zero hardware required',
      icon: Compass,
      color: 'text-cadence-deep',
      badge: 'Step 1: Calibration',
      description:
        'When you open Cadence, you answer three straightforward questions: your average wake-up time, your intended wind-down hour, and your natural circadian bias (Morning Lark, Steady Balancer, or Night Owl).',
      details: [
        'Anchors the suprachiasmatic biological day on your real wake time',
        'Accommodates night owls who do their best thinking after dark',
        'No invasive blood, saliva, or brainwave sensors needed',
      ],
    },
    {
      num: '02',
      title: 'Generate Your 24-Hour Energy Curve',
      subtitle: 'Deterministic mathematical modeling of alertness',
      icon: Activity,
      color: 'text-cadence-learning',
      badge: 'Step 2: Biological Mapping',
      description:
        'Using your routine data and chronobiology research, Cadence calculates your daily cycle. It pinpoints your primary Peak Focus window, your mid-afternoon recovery dip, your evening second wind, and your caffeine cutoff threshold.',
      details: [
        'Lark: Peak focus occurs ~2.0h to 4.5h after waking; dip at +6.5h to 9.0h',
        'Balancer: Peak focus at ~2.5h to 5.5h; dip at +6.5h to 8.5h',
        'Night Owl: Peak focus delayed to +6.5h to 10.5h post-waking',
      ],
    },
    {
      num: '03',
      title: 'Bio-Adaptive Task Placement',
      subtitle: 'Putting the right effort into the right window',
      icon: Layers,
      color: 'text-cadence-creative',
      badge: 'Step 3: Scheduling',
      description:
        'Instead of blindly packing calendar hours, Cadence pairs tasks with energy requirements. High-cognitive tasks get scheduled into peak hours, while low-friction administrative chores are directed into energy dips.',
      details: [
        'Deep Work & Strategy: Matched with high cortisol & alertness surges',
        'Inbox, Filing & Receipts: Protected within your low-energy dip',
        'Collaborative Meetings: Slotted into moderate transition periods',
      ],
    },
    {
      num: '04',
      title: '1-Tap Adaptive Re-plan',
      subtitle: 'Because real days never go exactly to script',
      icon: RotateCcw,
      color: 'text-cadence-exercise',
      badge: 'Step 4: Adaptation',
      description:
        'When an unexpected call overruns or a project emergency strikes, rigid calendars fail and create guilt. In Cadence, one tap triggers our Re-plan engine. It shifts remaining open tasks into available compatible slots without double-booking fixed appointments.',
      details: [
        'Protects locked external calendar commitments from Google Calendar',
        'Cascades priority tasks into remaining focus windows',
        'Removes procrastination anxiety and schedule bankruptcy',
      ],
    },
  ];

  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Page Header */}
      <div className="text-center max-w-3xl mx-auto mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cadence-deep/10 text-emerald-600 dark:text-cadence-deep text-xs font-bold uppercase tracking-wider mb-4 border border-cadence-deep/20">
          <Zap className="w-3.5 h-3.5" />
          <span>Under The Hood</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
          How Cadence works
        </h1>
        <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed">
          The engineering and chronobiology behind our daily schedule optimization engine.
        </p>
      </div>

      {/* Steps Breakdown */}
      <div className="space-y-12 max-w-4xl mx-auto">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className="p-8 sm:p-10 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border shadow-sm hover:border-cadence-deep/30 transition-colors"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b dark:border-neutral-800 border-neutral-100">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center font-doto font-bold text-lg text-neutral-900 dark:text-neutral-100 border dark:border-neutral-700 border-neutral-200">
                    {step.num}
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                      {step.badge}
                    </span>
                    <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
                      {step.title}
                    </h2>
                  </div>
                </div>
                <Icon className={`w-7 h-7 ${step.color} shrink-0`} />
              </div>

              <div className="mt-6 space-y-4">
                <p className="text-base text-neutral-700 dark:text-neutral-300 leading-relaxed">
                  {step.description}
                </p>

                <div className="pt-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3">
                    Key Mechanisms:
                  </h3>
                  <ul className="space-y-2">
                    {step.details.map((detail) => (
                      <li key={detail} className="flex items-start gap-2.5 text-sm text-neutral-600 dark:text-neutral-400">
                        <CheckCircle2 className="w-4 h-4 text-cadence-deep shrink-0 mt-0.5" />
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Calendar Coexistence Section */}
      <div className="mt-16 max-w-4xl mx-auto rounded-3xl p-8 sm:p-10 dark:bg-moonlight-surfaceMuted bg-daylight-surfaceMuted border dark:border-neutral-800 border-neutral-200">
        <div className="flex items-center gap-3 mb-4">
          <Calendar className="w-6 h-6 text-cadence-deep" />
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Harmonious Google Calendar Co-existence
          </h2>
        </div>
        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Cadence does not force you to ditch your existing calendar. Fixed appointments—like a client presentation, a dentist appointment, or a board meeting—are treated as immutable locked anchors. Cadence organizes your focus tasks, breaks, and admin blocks fluidly in the open spaces around them.
        </p>
      </div>

      {/* Non-Medical Disclaimer & Next Step */}
      <div className="mt-16 text-center max-w-2xl mx-auto space-y-6">
        <div className="inline-flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <ShieldCheck className="w-4 h-4 text-cadence-recovery" />
          <span>Cadence is a productivity system based on self-reported routines, not medical diagnostic software.</span>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/#interactive-demo"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-semibold dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <span>Try The Interactive Demo</span>
          </Link>
          <Link
            href="/waitlist"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all"
          >
            <span>Join Android Beta</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

