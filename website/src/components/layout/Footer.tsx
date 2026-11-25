import React from 'react';
import Link from 'next/link';
import { Activity, ShieldCheck, HeartHandshake, Sparkles, Mail } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t transition-colors dark:bg-moonlight-surface dark:border-moonlight-border bg-daylight-surface border-daylight-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-12">
          {/* Brand Column */}
          <div className="lg:col-span-2 space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-cadence-deep/15 border border-cadence-deep/30 flex items-center justify-center">
                <Activity className="w-4 h-4 text-cadence-deep" aria-hidden="true" />
              </div>
              <span className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                Cadence
              </span>
            </Link>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-sm leading-relaxed">
              Plan your day around your body’s natural energy peaks and afternoon dips. Works without any wearable, built Android-first for ambitious people who want calmer, sharper days.
            </p>
            <div className="flex items-center gap-3 pt-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-cadence-deep font-medium border border-emerald-500/20">
                <Sparkles className="w-3 h-3" /> Android Beta Coming Soon
              </span>
              <span>iOS planned</span>
            </div>
          </div>

          {/* Product Links */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-200">
              Product
            </h3>
            <ul className="space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
              <li>
                <Link href="/how-it-works" className="hover:text-cadence-deep transition-colors">
                  How it works
                </Link>
              </li>
              <li>
                <Link href="/#interactive-demo" className="hover:text-cadence-deep transition-colors">
                  Interactive Rhythm Demo
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-cadence-deep transition-colors">
                  Pricing (Free Beta)
                </Link>
              </li>
              <li>
                <Link href="/waitlist" className="hover:text-cadence-deep transition-colors">
                  Join Beta Waitlist
                </Link>
              </li>
              <li>
                <Link href="/blog" className="hover:text-cadence-deep transition-colors">
                  Engineering & Rhythm Blog
                </Link>
              </li>
            </ul>
          </div>

          {/* Audiences & Science */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-200">
              Rhythm Science
            </h3>
            <ul className="space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
              <li>
                <Link href="/science" className="hover:text-cadence-deep transition-colors">
                  Circadian Biology
                </Link>
              </li>
              <li>
                <Link href="/for-students" className="hover:text-cadence-deep transition-colors">
                  For Students (Exams & Study)
                </Link>
              </li>
              <li>
                <Link href="/for-professionals" className="hover:text-cadence-deep transition-colors">
                  For Professionals (Meeting Flow)
                </Link>
              </li>
              <li>
                <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-cadence-recovery" />
                  No Wearable Required
                </span>
              </li>
            </ul>
          </div>

          {/* Legal & Safety */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-900 dark:text-neutral-200">
              Safety & Legal
            </h3>
            <ul className="space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
              <li>
                <Link href="/privacy" className="hover:text-cadence-deep transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-cadence-deep transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>
                <a
                  href="mailto:hello@cadence-circadian.app"
                  className="hover:text-cadence-deep transition-colors flex items-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Contact Team</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Honest Non-Medical & Transparency Disclaimer */}
        <div className="mt-12 pt-8 border-t dark:border-moonlight-border border-daylight-border">
          <div className="rounded-2xl p-4 sm:p-5 dark:bg-moonlight-surfaceMuted/50 bg-daylight-surfaceMuted/60 border dark:border-moonlight-border border-daylight-border flex flex-col sm:flex-row items-start sm:items-center gap-3.5 text-xs text-neutral-600 dark:text-neutral-400">
            <HeartHandshake className="w-5 h-5 text-cadence-creative shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <div className="leading-relaxed">
              <strong className="text-neutral-900 dark:text-neutral-200 font-semibold">Important Transparency Notice:</strong>{' '}
              Cadence is an algorithmic calendar planning and personal productivity assistant. It calculates <em>estimates</em> of alertness and rest intervals based on your reported wake times and routine preferences. It is <strong>not a medical device</strong> and does not diagnose, monitor, or treat sleep apnea, insomnia, circadian sleep-wake rhythm disorders, or any other medical conditions.
            </div>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 gap-4">
            <p>© {new Date().getFullYear()} Cadence. All rights reserved. Google Play is a trademark of Google LLC.</p>
            <p className="flex items-center gap-2">
              <span>Zero tracking cookies</span>
              <span>•</span>
              <span>Privacy-first architecture</span>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

