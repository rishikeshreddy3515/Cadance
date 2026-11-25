'use client';

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface FaqItem {
  question: string;
  answer: string;
}

export const faqs: FaqItem[] = [
  {
    question: 'Does Cadence require a smartwatch, ring, or fitness tracker?',
    answer:
      'No. Cadence is explicitly designed to work without any wearable. By anchoring on your self-reported wake time, wind-down habits, and natural chronotype, Cadence computes mathematical estimates of your daily alertness rhythm. If you later choose to sync optional health data, Cadence can refine your curve, but the core scheduling intelligence is 100% functional standalone.',
  },
  {
    question: 'How does Cadence estimate my peak energy without biometric sensors?',
    answer:
      'Human alertness naturally ebbs and flows following a ~24-hour circadian rhythm driven by body temperature, cortisol, and homeostatic sleep pressure (adenosine). Extensive chronobiology literature shows that relative to your morning wake time and chronotype, cognitive focus peaks predictably between +2 to +5 hours post-waking, followed by a postprandial dip (+6.5 to +9 hours). Cadence models this curve algorithmically.',
  },
  {
    question: 'What happens when my meetings run over or my day slips?',
    answer:
      'Life happens. Unlike rigid calendar blocks that turn into guilt trips, Cadence features an Adaptive Re-plan engine. With one tap, it shifts remaining tasks into subsequent compatible energy windows without double-booking locked calendar appointments.',
  },
  {
    question: 'Is Cadence a medical product or diagnostic app?',
    answer:
      'Cadence is strictly a personal productivity and calendar planning tool. It is not a medical device, does not diagnose sleep disorders or circadian rhythm disorders, and should never replace qualified medical consultation.',
  },
  {
    question: 'Why is Android launching first, and when will iOS be available?',
    answer:
      'We are building Android first to provide deep integration with Google Calendar, Android alarm alarms, and local system notifications. An iOS edition is planned once our Android beta reaches production stability.',
  },
  {
    question: 'How much does Cadence cost during the beta?',
    answer:
      'Cadence is 100% free during our public beta. Beta participants will keep full access to core circadian scheduling capabilities without unexpected paywalls.',
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggle = (idx: number) => {
    setOpenIndex(openIndex === idx ? null : idx);
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };

  return (
    <div className="space-y-3.5 max-w-3xl mx-auto">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {faqs.map((faq, index) => {
        const isOpen = openIndex === index;
        return (
          <div
            key={faq.question}
            className="rounded-2xl border dark:border-neutral-800 border-neutral-200 dark:bg-moonlight-surface bg-daylight-surface overflow-hidden transition-colors"
          >
            <button
              type="button"
              onClick={() => toggle(index)}
              className="w-full text-left p-5 flex items-center justify-between gap-4 font-semibold text-neutral-900 dark:text-neutral-100 hover:text-cadence-deep transition-colors focus-visible:outline-none"
              aria-expanded={isOpen}
            >
              <span className="text-base sm:text-lg">{faq.question}</span>
              <ChevronDown
                className={`w-5 h-5 text-neutral-500 shrink-0 transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-cadence-deep' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-5 text-sm sm:text-base text-neutral-600 dark:text-neutral-300 leading-relaxed border-t dark:border-neutral-800/60 border-neutral-100 pt-3">
                {faq.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
