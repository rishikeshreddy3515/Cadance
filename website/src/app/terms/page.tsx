import React from 'react';
import type { Metadata } from 'next';
import { ShieldAlert, AlertTriangle, FileText, Mail } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Terms of Service — Cadence',
  description:
    'Cadence terms of service, beta participation agreements, non-medical productivity disclaimer, and user responsibilities.',
};

export default function TermsOfServicePage() {
  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
      {/* Draft Warning Banner */}
      <div className="mb-10 p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3.5">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed">
          <strong className="font-bold text-amber-900 dark:text-amber-300 block mb-0.5">
            [DRAFT TEMPLATE — REVIEW BEFORE OFFICIAL PUBLIC LAUNCH]
          </strong>
          These draft terms govern access to the Cadence beta platform and related services. Formal legal revisions will be enacted prior to the general consumer release.
        </div>
      </div>

      <header className="mb-10 space-y-2">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-neutral-900 dark:text-neutral-50 tracking-tight">
          Terms of Service
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Last Updated: November 2026 · Version 1.1 (Beta Edition)
        </p>
      </header>

      <div className="space-y-8 text-sm sm:text-base text-neutral-700 dark:text-neutral-300 leading-relaxed">
        {/* Explicit Non-Medical Warranty Disclaimer */}
        <section className="p-6 rounded-2xl bg-red-500/10 border border-red-500/20 space-y-2">
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-bold">
            <AlertTriangle className="w-5 h-5" />
            <h2 className="text-lg">Critical Non-Medical Disclaimer</h2>
          </div>
          <p className="text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
            Cadence is exclusively an organizational productivity tool designed to assist with personal time planning and schedule management. It is <strong>not a medical device</strong>, does not provide clinical diagnoses, does not monitor physiological distress, and does not prescribe medical intervention for sleep disorders or mental health conditions. Any circadian curve visualizations are theoretical approximations based on self-reported inputs. Never disregard professional medical advice because of information presented in Cadence.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-cadence-deep" />
            <span>1. Acceptance of Beta Terms</span>
          </h2>
          <p>
            By enrolling in the Cadence waitlist or using the Cadence Android mobile application, you agree to comply with and be bound by these Terms. If you do not agree, please do not use our services.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            2. Beta Nature of the Application
          </h2>
          <p>
            You acknowledge that Cadence is currently distributed as a pre-release beta. Beta software may contain bugs, performance hitches, or synchronization delays. The service is provided on an &quot;AS IS&quot; and &quot;AS AVAILABLE&quot; basis without warranties of any kind.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            3. User Conduct & Acceptable Use
          </h2>
          <p>
            You agree not to reverse engineer, decompile, or attempt to extract the source code of the Cadence mobile client or proprietary circadian scheduling logic, nor use the service for any unlawful or abusive activities.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            4. Limitation of Liability
          </h2>
          <p>
            To the maximum extent permitted by applicable law, Cadence and its operators shall not be liable for any direct, indirect, incidental, or consequential damages resulting from schedule conflicts, missed meetings, or lost productivity resulting from app use.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
            5. Inquiries & Legal Notices
          </h2>
          <p>For questions regarding these Terms, contact:</p>
          <div className="p-4 rounded-xl dark:bg-neutral-900 bg-neutral-100 text-sm font-mono flex items-center gap-2">
            <Mail className="w-4 h-4 text-cadence-deep" />
            <a href="mailto:legal@cadence-circadian.app" className="hover:text-cadence-deep underline">
              legal@cadence-circadian.app
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}

