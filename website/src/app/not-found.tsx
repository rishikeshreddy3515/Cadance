import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Activity, Compass } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="w-16 h-16 rounded-3xl bg-cadence-exercise/15 border border-cadence-exercise/30 flex items-center justify-center mx-auto text-cadence-exercise">
          <Activity className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="font-doto text-4xl sm:text-5xl font-extrabold text-cadence-deep">
            404
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-neutral-900 dark:text-neutral-50">
            Out of Rhythm
          </h1>
          <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
            Even the most synchronized circadian cycles hit an unexpected dip. The page you requested doesn’t exist or has been shifted into another window.
          </p>
        </div>

        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 transition-all shadow hover:scale-105"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Cadence Flow</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

