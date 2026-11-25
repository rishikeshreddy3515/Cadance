import React from 'react';
import { Users, Shield } from 'lucide-react';

export function SocialProofPlaceholder() {
  return (
    <div className="py-12 border-y dark:border-neutral-800/80 border-neutral-200/80 dark:bg-moonlight-surfaceMuted/30 bg-daylight-surfaceMuted/40">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-200/50 dark:bg-neutral-800 text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-3">
          <Shield className="w-3.5 h-3.5 text-cadence-deep" />
          <span>Beta Testing Cohort Notice</span>
        </div>
        <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">
          Real Feedback Coming Soon from Early Android Testers
        </h3>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-xl mx-auto leading-relaxed">
          We refuse to publish manufactured testimonials or fake app ratings. The first verified feedback from our student and professional pilot groups will be posted directly here as beta rounds conclude.
        </p>
        <div className="mt-6 flex items-center justify-center gap-6 text-xs text-neutral-500 dark:text-neutral-400">
          <span className="flex items-center gap-1.5">
            <Users className="w-4 h-4 text-cadence-deep" />
            <span>Closed Pilot Launching Q1</span>
          </span>
          <span>•</span>
          <span>Zero Paid Endorsements</span>
          <span>•</span>
          <span>100% Unfiltered Reviews</span>
        </div>
      </div>
    </div>
  );
}

