import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Briefcase,
  Zap,
  Calendar,
  RotateCcw,
  ShieldCheck,
  ArrowRight,
  Clock,
  Layers,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Cadence for Knowledge Professionals — Protect Deep Focus',
  description:
    'Stop fighting the calendar Tetris of back-to-back meetings. Defend your biological peak focus windows for high-value output.',
};

export default function ForProfessionalsPage() {
  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="text-center max-w-3xl mx-auto mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cadence-deep/15 text-emerald-600 dark:text-cadence-deep text-xs font-bold uppercase tracking-wider mb-4 border border-cadence-deep/30">
          <Briefcase className="w-4 h-4" />
          <span>Professional Output Architecture</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
          Reclaim 2 to 3 hours of real deep work every day.
        </h1>
        <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Defend your biological peak against fragmented calendars and 2 PM brain fog. Put complex problem solving where your executive function thrives.
        </p>
        <div className="mt-8 flex justify-center">
          <Link
            href="/waitlist"
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all hover:scale-105"
          >
            <span>Get Professional Beta (Free)</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* The Problem: Fragmented Meeting Fatigue */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto mb-16">
        <div className="p-7 sm:p-8 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <span className="text-xs font-bold uppercase tracking-wider text-red-500 block mb-2">
            The Calendar Tetris Trap
          </span>
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 mb-4">
            Scattered 30-minute meetings destroy focus
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            When coworkers drop status meetings at 10:00 AM, 11:30 AM, and 2:00 PM, your brain never enters flow state. Research on cognitive context switching shows it takes ~23 minutes to refocus after each interruption. By 3 PM, you are drained, yet your most strategic work hasn’t even started.
          </p>
        </div>

        <div className="p-7 sm:p-8 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border border-cadence-deep/30 dark:bg-moonlight-surfaceMuted/50">
          <span className="text-xs font-bold uppercase tracking-wider text-cadence-deep block mb-2">
            The Circadian Defense
          </span>
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 mb-4">
            Shield peak focus; push meetings to transitions
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            Cadence identifies your natural morning peak (e.g., 08:30 - 11:30 for a Lark or 09:30 - 12:30 for a Balancer) and builds an unshakeable boundary around it. Routine meetings get grouped in the second wind, and email triage fills the post-lunch dip. You deliver high-leverage output before lunch.
          </p>
        </div>
      </div>

      {/* Scenario Walkthrough: Back-to-Back Meeting Day */}
      <div className="max-w-4xl mx-auto rounded-3xl p-8 sm:p-12 dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border mb-16">
        <div className="flex items-center gap-3 mb-6">
          <Calendar className="w-6 h-6 text-cadence-deep" />
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
            Real Scenario: High-Meeting Day (Morning Lark Chronotype)
          </h2>
        </div>

        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-cadence-deep/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-cadence-deep uppercase tracking-wider block">
                08:30 - 11:00 — Peak Focus Window (Deep Work)
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                System architecture design & complex code review. Slack notifications muted.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-cadence-deep text-neutral-950">
              Protected Deep Work
            </span>
          </div>

          <div className="p-4 rounded-2xl dark:bg-neutral-900/60 bg-neutral-100/70 border dark:border-neutral-800 border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider block">
                11:15 - 12:30 — Team Sprint Planning (Locked Calendar Event)
              </span>
              <p className="text-sm text-neutral-700 dark:text-neutral-300 font-medium">
                Google Calendar synchronized event. High-engagement group discussion.
              </p>
            </div>
            <span className="font-doto text-xs font-bold text-neutral-400">Locked Sync</span>
          </div>

          <div className="p-4 rounded-2xl bg-purple-500/10 border border-cadence-admin/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-purple-600 dark:text-cadence-admin uppercase tracking-wider block">
                13:30 - 15:00 — Circadian Postprandial Dip (Low Energy)
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                Inbox zero, reviewing Jira tickets, filing expenses. Low executive overhead.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-500/20 text-purple-700 dark:text-cadence-admin">
              Dip Protection
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-amber-600 dark:text-cadence-learning uppercase tracking-wider block">
                14:30 — Caffeine Cutoff Rule of Thumb
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                Cutoff for coffee/espresso (8.5h prior to 23:00 sleep).
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-700 dark:text-cadence-learning">
              Caffeine Cutoff
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider block">
                15:45 - 17:30 — Second Wind (Collaborative / 1-on-1s)
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                Direct report mentorship, roadmap reviews, cross-functional discussions.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-500/20 text-blue-700 dark:text-blue-400">
              Second Wind
            </span>
          </div>
        </div>

        {/* Adaptive Replan callout */}
        <div className="mt-6 p-4 rounded-2xl border dark:border-neutral-800 border-neutral-200 bg-neutral-50 dark:bg-neutral-900/40 flex items-start gap-3">
          <RotateCcw className="w-5 h-5 text-cadence-deep shrink-0 mt-0.5" />
          <div className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
            <strong className="text-neutral-900 dark:text-neutral-200 font-semibold">What if the 11:15 meeting runs over by 40 minutes?</strong>{' '}
            Tap <span className="font-semibold text-cadence-deep">Replan</span>. Cadence recognizes the conflict, preserves your 13:30 lunch, and compresses non-urgent tasks into the late afternoon without manual dragging.
          </div>
        </div>
      </div>

      {/* Feature Highlights for Professionals */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto mb-16">
        <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <Calendar className="w-6 h-6 text-cadence-deep mb-3" />
          <h3 className="font-bold text-neutral-900 dark:text-neutral-100">
            Google Calendar Sync
          </h3>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            Imports client calls, stakeholder check-ins, and external appointments. Treats them as locked anchors.
          </p>
        </div>

        <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <ShieldCheck className="w-6 h-6 text-cadence-recovery mb-3" />
          <h3 className="font-bold text-neutral-900 dark:text-neutral-100">
            Zero Tracking & Enterprise Privacy
          </h3>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            Your schedule data is strictly private. We never sell, rent, or train commercial models on your calendar events.
          </p>
        </div>

        <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <Clock className="w-6 h-6 text-cadence-admin mb-3" />
          <h3 className="font-bold text-neutral-900 dark:text-neutral-100">
            Android Native Efficiency
          </h3>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            Built for speed and battery life. Smooth haptics, dark Moonlight theme, and zero bloat.
          </p>
        </div>
      </div>

      {/* CTA */}
      <div className="text-center max-w-xl mx-auto">
        <h3 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 mb-3">
          Defend your focus with Cadence
        </h3>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
          Join the closed professional beta on Android.
        </p>
        <Link
          href="/waitlist"
          className="inline-flex items-center gap-2 px-8 py-4 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all hover:scale-105"
        >
          <span>Claim Professional Beta Access</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}

