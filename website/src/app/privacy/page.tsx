import React from 'react';
import type { Metadata } from 'next';
import { ShieldAlert, Lock, EyeOff, Mail } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy — Cadence',
  description:
    'Cadence privacy principles, zero tracking cookie commitment, data protection, and local-first routine processing.',
};

export default function PrivacyPolicyPage() {
  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
      {/* Draft Warning Banner */}
      <div className="mb-10 p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3.5">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed">
          <strong className="font-bold text-amber-900 dark:text-amber-300 block mb-0.5">
            [DRAFT TEMPLATE — REVIEW BEFORE OFFICIAL PUBLIC LAUNCH]
          </strong>
          This document serves as our pre-launch privacy framework. It outlines our architectural commitments to privacy-first, zero-tracker engineering. Final legal counsel review will be conducted prior to General Availability.
        </div>
      </div>

      <header className="mb-10 space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-neutral-900 dark:text-neutral-50 tracking-tight">
          Privacy Policy
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Last Updated: November 2026 · Version 1.1 (Beta)
        </p>
      </header>

      <div className="space-y-8 text-sm sm:text-base text-neutral-700 dark:text-neutral-300 leading-relaxed">
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <Lock className="w-5 h-5 text-cadence-deep" />
            <span>1. Our Core Privacy Philosophy</span>
          </h2>
          <p>
            At Cadence, we believe your personal routine, biological rhythms, and daily calendar commitments are strictly confidential. We do not sell your personal information, we do not package behavioral profiles for advertising networks, and we never train public third-party generative models on your private tasks or calendar titles.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <EyeOff className="w-5 h-5 text-cadence-deep" />
            <span>2. Information We Collect</span>
          </h2>
          <p>We collect and process the following categories of information solely to deliver circadian schedule planning:</p>
          <ul className="list-disc pl-6 space-y-2 text-neutral-600 dark:text-neutral-400 text-sm">
            <li>
              <strong>Account & Routine Information:</strong> Your email address (for waitlist and account verification), target wake time, target wind-down time, and self-identified chronotype preference.
            </li>
            <li>
              <strong>Tasks & Calendar Events:</strong> Task titles, estimated durations, priority tags, and synchronized calendar appointment time slots necessary to calculate conflict-free schedules.
            </li>
            <li>
              <strong>Optional Health Connect Metrics:</strong> If you voluntarily enable Android Health Connect in a native build, Cadence may read sleep duration, heart rate, and HRV records to refine alertness estimates. In Expo Go or when disconnected, health telemetry stays unavailable and unmeasured.
            </li>
            <li>
              <strong>Derived AI Scheduling Features:</strong> When an authenticated user requests AI scheduling, only derived routine windows, free slots, and capped task labels are sent through Cadence&apos;s Supabase Edge Function. Raw HRV numbers, full calendar notes, and private emails are never sent.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            3. No Third-Party Tracking Cookies
          </h2>
          <p>
            The Cadence marketing website and web application do not employ third-party tracking pixels, surveillance trackers, or cross-site fingerprinting scripts. We store only essential waitlist and functional state without advertising telemetry.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            4. Google Calendar Integration Scope
          </h2>
          <p>
            When you connect Google Calendar, Cadence requests read-only permission (<code className="text-xs font-mono">calendar.readonly</code>) solely to inspect your busy appointment intervals so automated scheduling and replanning never double-book external meetings. Cadence does not create, modify, or delete events inside your Google Calendar and never accesses email messages or Drive files.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            5. Data Retention &amp; Deletion
          </h2>
          <p>
            You have the absolute right to export or permanently purge your account data at any time. Encrypted authentication and OAuth credentials reside in native SecureStore on device, and deleting your account cascades removal across Supabase tables.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            6. Contact &amp; Data Protection Inquiries
          </h2>
          <p>
            For inquiries regarding this policy or data deletion requests, contact our privacy team directly:
          </p>
          <div className="p-4 rounded-xl dark:bg-neutral-900 bg-neutral-100 text-sm font-mono flex items-center gap-2">
            <Mail className="w-4 h-4 text-cadence-deep" />
            <a href="mailto:privacy@cadence-circadian.app" className="hover:text-cadence-deep underline">
              privacy@cadence-circadian.app
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}

