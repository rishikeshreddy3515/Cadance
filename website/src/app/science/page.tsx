import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Brain,
  Sun,
  Moon,
  Coffee,
  ExternalLink,
  ShieldAlert,
  ArrowRight,
  BookOpen,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'The Science of Circadian Alertness — Cadence',
  description:
    'An honest, plain-language look at chronobiology, the two-process model of sleep-wake regulation, chronotypes, and why timing matters for cognitive output.',
};

export default function SciencePage() {
  const references = [
    {
      title: 'Circadian Rhythms Fact Sheet',
      institution: 'National Institute of General Medical Sciences (NIH)',
      url: 'https://www.nigms.nih.gov/education/fact-sheets/Pages/circadian-rhythms.aspx',
      summary:
        'Foundational overview of the suprachiasmatic nucleus (SCN) and molecular clock mechanisms that govern ~24-hour cycles of alertness, hormones, and core body temperature.',
    },
    {
      title: 'The Two-Process Model of Sleep Regulation',
      institution: 'Borbély et al. / Sleep Medicine Reviews',
      url: 'https://pubmed.ncbi.nlm.nih.gov/11261399/',
      summary:
        'The definitive dual-model showing how Process S (adenosine sleep pressure) and Process C (circadian arousal drive) interact to dictate daytime cognitive acuity.',
    },
    {
      title: 'Chronotype and Human Cognitive Performance',
      institution: 'Sleep Research Society (SLEEP Journal)',
      url: 'https://academic.oup.com/sleep',
      summary:
        'Empirical research demonstrating how Morning, Intermediate, and Evening chronotypes experience distinct temporal shifts in peak working memory, executive function, and psychomotor vigilance.',
    },
    {
      title: 'Circadian Rhythms and Cognitive Performance',
      institution: 'Nature Reviews Neuroscience',
      url: 'https://www.nature.com/articles/nrn2795',
      summary:
        'Synthesis of human neurological data illustrating that complex analytical processing and sustained attention fluctuate predictably across biological day phases.',
    },
  ];

  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="text-center max-w-3xl mx-auto mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cadence-deep/10 text-emerald-600 dark:text-cadence-deep text-xs font-bold uppercase tracking-wider mb-4 border border-cadence-deep/20">
          <BookOpen className="w-3.5 h-3.5" />
          <span>Peer-Reviewed Foundations</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
          The Science of Daily Rhythms
        </h1>
        <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed">
          How chronobiology explains why you feel unstoppable at 10 AM, groggy at 2:30 PM, and what you can do about it without buying a wearable.
        </p>
      </div>

      {/* Prominent Medical Disclaimer Alert */}
      <div className="max-w-4xl mx-auto mb-16 p-6 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-4">
        <ShieldAlert className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1.5 text-sm text-neutral-800 dark:text-neutral-200">
          <strong className="font-bold text-amber-900 dark:text-amber-300 text-base block">
            General Guidance Notice — Not Medical Advice
          </strong>
          <p className="leading-relaxed">
            The concepts described below represent general educational summaries of published chronobiology literature. Cadence generates mathematical approximations and estimates based on self-reported routines. It does not provide medical diagnostic counsel, physiological measurements, or treatment for chronic sleep disorders (such as sleep apnea, narcolepsy, or delayed sleep phase syndrome). Always consult a licensed medical professional for health concerns.
          </p>
        </div>
      </div>

      {/* Main Explanations */}
      <div className="max-w-4xl mx-auto space-y-12">
        {/* Section 1: The Two Forces */}
        <div className="p-8 sm:p-10 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
          <div className="flex items-center gap-3 mb-4">
            <Brain className="w-6 h-6 text-cadence-deep" />
            <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
              The Two Forces That Govern Your Daily Energy
            </h2>
          </div>
          <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
            Sleep scientists model human wakefulness using the classic <strong>Two-Process Model</strong> (first formalized by Alexander Borbély):
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
            <div className="p-5 rounded-2xl dark:bg-moonlight-surfaceMuted bg-daylight-surfaceMuted border dark:border-neutral-800 border-neutral-200">
              <span className="text-xs font-bold uppercase tracking-wider text-cadence-deep block mb-1">
                Process S (Sleep Pressure)
              </span>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                From the moment you wake up, your brain burns energy (ATP), causing a biochemical byproduct called <strong>adenosine</strong> to accumulate. Like an hourglass filling with sand, sleep pressure steadily builds throughout the day until cleared during deep sleep.
              </p>
            </div>
            <div className="p-5 rounded-2xl dark:bg-moonlight-surfaceMuted bg-daylight-surfaceMuted border dark:border-neutral-800 border-neutral-200">
              <span className="text-xs font-bold uppercase tracking-wider text-cadence-learning block mb-1">
                Process C (Circadian Drive)
              </span>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Controlled by your brain’s master clock (the suprachiasmatic nucleus), Process C sends rhythmic waves of alertness by regulating body temperature, cortisol, and alertness. It pushes back against Process S during morning and late afternoon.
              </p>
            </div>
          </div>
        </div>

        {/* Section 2: Why the Afternoon Dip is Real */}
        <div className="p-8 sm:p-10 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
          <div className="flex items-center gap-3 mb-4">
            <Sun className="w-6 h-6 text-cadence-admin" />
            <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
              Why the 2:30 PM Dip is Biological, Not Weakness
            </h2>
          </div>
          <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
            Many people blame their afternoon slump on lunch, carbohydrates, or poor self-discipline. While heavy meals can worsen sleepiness, chronobiology proves the <strong>postprandial dip</strong> is an innate circadian feature.
          </p>
          <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed mt-3">
            Approximately 7 to 9 hours after your natural wake time, core body temperature experiences a slight drop, and the circadian arousal signal briefly wavers before surging back in the evening. In Cadence, we don’t fight this dip; we protect it by scheduling low-cognitive administrative work (emails, receipts, filing) during this dip.
          </p>
        </div>

        {/* Section 3: Chronotypes */}
        <div className="p-8 sm:p-10 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
          <div className="flex items-center gap-3 mb-4">
            <Moon className="w-6 h-6 text-cadence-creative" />
            <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
              Chronotypes: Why One Schedule Doesn’t Fit All
            </h2>
          </div>
          <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
            Your chronotype is the natural manifestation of your internal biological clock. In Cadence, we categorize routines into three practical archetypes:
          </p>
          <div className="space-y-3 mt-4 text-sm text-neutral-700 dark:text-neutral-300">
            <div className="p-4 rounded-xl border dark:border-neutral-800 border-neutral-200">
              <strong className="text-cadence-deep font-bold">Morning Lark (~25% of population):</strong> Wakes naturally early, experiences peak executive focus between +2.0h and +4.5h post-wake, and feels wind-down cues early in the evening.
            </div>
            <div className="p-4 rounded-xl border dark:border-neutral-800 border-neutral-200">
              <strong className="text-cadence-learning font-bold">Steady Balancer (~50% of population):</strong> Follows standard solar hours. Peaks mid-morning (+2.5h to +5.5h post-wake), dips early afternoon (+6.5h to +8.5h), and enjoys a steady second wind.
            </div>
            <div className="p-4 rounded-xl border dark:border-neutral-800 border-neutral-200">
              <strong className="text-cadence-admin font-bold">Night Owl (~25% of population):</strong> Exhibits a delayed circadian phase. Alertness rises slowly after waking; peak analytical clarity arrives in the late afternoon and evening (+6.5h to +10.5h post-wake).
            </div>
          </div>
        </div>

        {/* Section 4: Caffeine Cutoff */}
        <div className="p-8 sm:p-10 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border">
          <div className="flex items-center gap-3 mb-4">
            <Coffee className="w-6 h-6 text-cadence-meals" />
            <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
              The 8.5-Hour Caffeine Cutoff Rule of Thumb
            </h2>
          </div>
          <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
            Caffeine does not give you more energy; it is an <em>adenosine antagonist</em>. It temporarily blocks adenosine from binding to receptors, disguising sleep pressure. Caffeine has an average half-life of 5 to 7 hours and a quarter-life of up to 12 hours.
          </p>
          <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed mt-3">
            Even if you can fall asleep with caffeine in your bloodstream, research shows it severely reduces restorative slow-wave (deep) sleep. Cadence provides a transparent rule-of-thumb cutoff (calculated as sleep time minus 8.5 hours) to ensure restorative rest.
          </p>
        </div>

        {/* References List */}
        <div className="pt-4">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-50 mb-6 flex items-center gap-2">
            <span>Reputable Sources & Further Reading</span>
          </h2>
          <div className="space-y-4">
            {references.map((ref) => (
              <a
                key={ref.title}
                href={ref.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block p-5 rounded-2xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border hover:border-cadence-deep/40 transition-all group"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-neutral-900 dark:text-neutral-100 group-hover:text-cadence-deep transition-colors">
                    {ref.title}
                  </span>
                  <ExternalLink className="w-4 h-4 text-neutral-400 group-hover:text-cadence-deep shrink-0" />
                </div>
                <span className="text-xs text-neutral-500 font-medium block mt-1">
                  {ref.institution}
                </span>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-2 leading-relaxed">
                  {ref.summary}
                </p>
              </a>
            ))}
          </div>
        </div>

        {/* CTA */}
        <div className="pt-8 text-center">
          <Link
            href="/waitlist"
            className="inline-flex items-center gap-2 px-8 py-4 rounded-xl text-base font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all hover:scale-105"
          >
            <span>Experience Circadian Scheduling on Android</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}

