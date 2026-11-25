import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  HeartHandshake,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Pricing — Free During Beta | Cadence',
  description:
    'Cadence is 100% free during public beta. No artificial tiers, no invented prices, and no credit card required.',
};

export default function PricingPage() {
  const betaFeatures = [
    'Full Circadian Rhythm Alertness Curve estimation',
    'Morning Peak Focus & Afternoon Dip window mapping',
    '8.5-Hour pre-sleep Caffeine Cutoff guidance & countdown',
    'Adaptive 1-Tap Re-plan for meeting disruptions',
    'Read-only Google Calendar sync (locks external events automatically)',
    'Moonlight (dark) & Daylight (light) distraction-free themes',
    '100% functional standalone — zero wearable required',
    'Optional Android Health Connect biometric refinement (native build)',
    'Direct feedback channel with core founding engineers',
  ];

  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cadence-deep/10 text-emerald-600 dark:text-cadence-deep text-xs font-bold uppercase tracking-wider mb-4 border border-cadence-deep/20">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Transparent Commitment</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
          Simple, honest pricing.
        </h1>
        <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed">
          We do not believe in invented price tiers or artificial countdown clocks. Cadence is completely free during our public beta.
        </p>
      </div>

      {/* Single Pricing Card */}
      <div className="max-w-xl mx-auto">
        <div className="rounded-3xl p-8 sm:p-10 dark:bg-moonlight-surface bg-daylight-surface border-2 border-cadence-deep shadow-2xl relative overflow-hidden">
          {/* Badge */}
          <div className="absolute top-6 right-6">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-cadence-deep text-neutral-950 uppercase tracking-wider">
              Public Beta
            </span>
          </div>

          <div className="space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
              Cadence Early Cohort
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-5xl sm:text-6xl font-extrabold text-neutral-900 dark:text-neutral-50 font-doto">
                $0
              </span>
              <span className="text-base text-neutral-600 dark:text-neutral-400 font-medium">
                / completely free during beta
              </span>
            </div>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Full access to the Android app, circadian scheduling algorithms, and adaptive re-planning. No credit card, no subscription traps.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t dark:border-neutral-800 border-neutral-100 space-y-3.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-neutral-200">
              What’s Included:
            </h2>
            <ul className="space-y-3">
              {betaFeatures.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300">
                  <CheckCircle2 className="w-4 h-4 text-cadence-deep shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 pt-6">
            <Link
              href="/waitlist"
              className="w-full inline-flex items-center justify-center gap-2 py-4 px-6 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow-lg shadow-cadence-deep/20 transition-all hover:scale-[1.02] active:scale-95"
            >
              <span>Join Android Beta Waitlist</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="mt-4 text-center">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Android first · Google Play link coming soon
            </span>
          </div>
        </div>

        {/* Post-Beta Promise */}
        <div className="mt-8 p-6 rounded-2xl dark:bg-moonlight-surfaceMuted bg-daylight-surfaceMuted border dark:border-neutral-800 border-neutral-200 flex items-start gap-3.5 text-xs text-neutral-600 dark:text-neutral-400">
          <HeartHandshake className="w-5 h-5 text-cadence-creative shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <strong className="text-neutral-900 dark:text-neutral-200 font-semibold block mb-1">
              Our Long-Term Promise to Beta Participants:
            </strong>
            When Cadence eventually introduces optional premium plans for enterprise teams, all verified early beta users will receive grandfathered lifetime access to core circadian scheduling capabilities.
          </div>
        </div>
      </div>
    </div>
  );
}

