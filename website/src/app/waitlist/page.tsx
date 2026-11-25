import React from 'react';
import type { Metadata } from 'next';
import { WaitlistForm } from '@/components/waitlist/WaitlistForm';
import {
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Smartphone,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Join Android Beta Waitlist — Cadence',
  description:
    'Claim early access to Cadence for Android. Schedule your day around biological energy, works without any wearable.',
};

export default function WaitlistPage() {
  const betaPerks = [
    'Priority invitation to the closed Google Play internal test track',
    'Direct contact with the core product and engineering team',
    'Grandfathered status for future premium capabilities',
    'No hardware requirements: operates 100% standalone without wearables',
  ];

  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      <div className="max-w-2xl mx-auto text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cadence-deep/10 text-emerald-600 dark:text-cadence-deep text-xs font-bold uppercase tracking-wider border border-cadence-deep/20">
          <Smartphone className="w-4 h-4" />
          <span>Android Beta Cohort Open</span>
        </div>

        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
          Get Cadence for Android
        </h1>

        <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Be among the first to experience circadian daily planning. Enter your email below to reserve your beta spot and receive your private test build link.
        </p>

        {/* Waitlist Form Card */}
        <div className="mt-8 p-6 sm:p-8 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border shadow-xl text-left">
          <WaitlistForm />
        </div>

        {/* Beta Perks */}
        <div className="mt-12 text-left p-6 sm:p-8 rounded-3xl dark:bg-moonlight-surfaceMuted bg-daylight-surfaceMuted border dark:border-neutral-800 border-neutral-200 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-neutral-200">
            What Beta Participants Receive:
          </h2>
          <ul className="space-y-2.5">
            {betaPerks.map((perk) => (
              <li key={perk} className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300">
                <CheckCircle2 className="w-4 h-4 text-cadence-deep shrink-0 mt-0.5" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-4 flex items-center justify-center gap-6 text-xs text-neutral-500 dark:text-neutral-400">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-cadence-recovery" />
            <span>Zero Spam Guarantee</span>
          </span>
          <span>•</span>
          <span>One-Click Unsubscribe</span>
          <span>•</span>
          <span>Encrypted Storage</span>
        </div>
      </div>
    </div>
  );
}

