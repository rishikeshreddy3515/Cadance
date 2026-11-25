import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  GraduationCap,
  Sparkles,
  BookOpen,
  Coffee,
  CheckCircle2,
  ArrowRight,
  BrainCircuit,
  AlarmClock,
  RotateCcw,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Cadence for Students — Master Exam Week Without Burnout',
  description:
    'Study with your biological rhythm. Maximize exam memory retention during natural focus peaks, protect your sleep, and ditch all-night panic.',
};

export default function ForStudentsPage() {
  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="text-center max-w-3xl mx-auto mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cadence-learning/15 text-amber-600 dark:text-cadence-learning text-xs font-bold uppercase tracking-wider mb-4 border border-cadence-learning/30">
          <GraduationCap className="w-4 h-4" />
          <span>Academic Focus Architecture</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
          Ace your exams. Keep your sanity.
        </h1>
        <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Stop staring blankly at textbooks at 2 PM. Cadence schedules your toughest study blocks when your brain can actually absorb and retain complex concepts.
        </p>
        <div className="mt-8 flex justify-center">
          <Link
            href="/waitlist"
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all hover:scale-105"
          >
            <span>Get Student Beta (Free)</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* The Student Reality vs The Circadian Fix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto mb-16">
        <div className="p-7 sm:p-8 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <span className="text-xs font-bold uppercase tracking-wider text-red-500 block mb-2">
            The All-Nighter Trap
          </span>
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 mb-4">
            Why cramming until 3 AM fails
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            When you pull all-nighters fueled by energy drinks, sleep deprivation dismantles hippocampal synaptic plasticity. You might read 50 pages, but your brain cannot transfer short-term working memory into long-term recall without slow-wave sleep. You wake up for the test exhausted, with brain fog and blank recall.
          </p>
        </div>

        <div className="p-7 sm:p-8 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border border-cadence-deep/30 dark:bg-moonlight-surfaceMuted/50">
          <span className="text-xs font-bold uppercase tracking-wider text-cadence-deep block mb-2">
            The Cadence Approach
          </span>
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 mb-4">
            High retention in half the study time
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            By shifting high-difficulty analytical study into your natural morning focus peak, retention increases with far less mental strain. When the 2:30 PM slump hits, you don’t feel guilty—you organize flashcards or take a real walk. You finish studying by evening, protect your sleep, and perform with sharp recall.
          </p>
        </div>
      </div>

      {/* Scenario Walkthrough: Exam Week Schedule */}
      <div className="max-w-4xl mx-auto rounded-3xl p-8 sm:p-12 dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border mb-16">
        <div className="flex items-center gap-3 mb-6">
          <BrainCircuit className="w-6 h-6 text-cadence-learning" />
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
            Real Scenario: Exam Week Rhythm (Steady Balancer Chronotype)
          </h2>
        </div>

        <div className="space-y-4">
          <div className="p-4 rounded-2xl dark:bg-neutral-900/60 bg-neutral-100/70 border dark:border-neutral-800 border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-cadence-deep uppercase tracking-wider block">
                07:30 — Wake & Sunlight Exposure
              </span>
              <p className="text-sm text-neutral-700 dark:text-neutral-300 font-medium">
                Wake, hydrate, light breakfast. Biological clock resets via morning light.
              </p>
            </div>
            <span className="font-doto text-xs font-bold text-neutral-500">Baseline</span>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-cadence-deep/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-cadence-deep uppercase tracking-wider block">
                09:30 - 12:30 — Peak Focus Window (Deep Work)
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                Organic Chemistry problem sets & physics equations. Highest synaptic retention.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-cadence-deep text-neutral-950">
              Peak Focus
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-purple-500/10 border border-cadence-admin/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-purple-600 dark:text-cadence-admin uppercase tracking-wider block">
                14:00 - 15:30 — Natural Circadian Dip (Low Effort)
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                Organizing lecture slides, filing references, printing notes, laundry. Zero guilt.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-500/20 text-purple-700 dark:text-cadence-admin">
              Low Cognitive
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-amber-600 dark:text-cadence-learning uppercase tracking-wider block">
                15:45 — Caffeine Cutoff Rule of Thumb
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                Last coffee of the day. Ensures caffeine clears receptors before 23:15 wind-down.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-700 dark:text-cadence-learning">
              Cutoff Limit
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider block">
                17:00 - 18:30 — Second Wind (Collaborative Study)
              </span>
              <p className="text-sm text-neutral-800 dark:text-neutral-100 font-medium">
                Group revision session, quiz questions, discussing exam essays with classmates.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-500/20 text-blue-700 dark:text-blue-400">
              Second Wind
            </span>
          </div>
        </div>
      </div>

      {/* Built For Student Budgets & Schedules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto mb-16">
        <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <Sparkles className="w-6 h-6 text-cadence-deep mb-3" />
          <h3 className="font-bold text-neutral-900 dark:text-neutral-100">
            No \$300 Wearable Needed
          </h3>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            College budgets shouldn’t be locked out of circadian optimization. Cadence works cleanly on any modern Android device.
          </p>
        </div>

        <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <RotateCcw className="w-6 h-6 text-cadence-learning mb-3" />
          <h3 className="font-bold text-neutral-900 dark:text-neutral-100">
            Adapts When Class Overruns
          </h3>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            If a lab runs late or a bus is delayed, 1-tap replan recalculates your study schedule automatically.
          </p>
        </div>

        <div className="p-6 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-neutral-800 border-neutral-200">
          <BookOpen className="w-6 h-6 text-cadence-creative mb-3" />
          <h3 className="font-bold text-neutral-900 dark:text-neutral-100">
            100% Free During Beta
          </h3>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            Full access to circadian scheduling, task sorting, and adaptive replanning without paywalls.
          </p>
        </div>
      </div>

      {/* CTA */}
      <div className="text-center max-w-xl mx-auto">
        <h3 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 mb-3">
          Get Cadence for your next exam cycle
        </h3>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
          Join the closed student beta cohort on Android.
        </p>
        <Link
          href="/waitlist"
          className="inline-flex items-center gap-2 px-8 py-4 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all hover:scale-105"
        >
          <span>Claim Student Beta Access</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}

