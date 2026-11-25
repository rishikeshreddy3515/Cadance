import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { blogPosts } from '@/content/blog/posts';
import { BookOpen, Clock, ArrowRight, Sparkles } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Blog — Chronobiology, Focus & Engineering | Cadence',
  description:
    'Deep dives into circadian rhythm scheduling, cognitive focus optimization, and building mobile tools that respect human biology.',
};

export default function BlogIndexPage() {
  return (
    <div className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto mb-16">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cadence-deep/10 text-emerald-600 dark:text-cadence-deep text-xs font-bold uppercase tracking-wider mb-4 border border-cadence-deep/20">
          <BookOpen className="w-3.5 h-3.5" />
          <span>Cadence Dispatch</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-neutral-900 dark:text-neutral-50">
          The Cadence Journal
        </h1>
        <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Essays on chronobiology, calendar architecture, and designing high-output days without burnout.
        </p>
      </div>

      {/* Posts Grid */}
      <div className="max-w-4xl mx-auto grid grid-cols-1 gap-8">
        {blogPosts.map((post) => (
          <article
            key={post.slug}
            className="p-8 sm:p-10 rounded-3xl dark:bg-moonlight-surface bg-daylight-surface border dark:border-moonlight-border border-daylight-border hover:border-cadence-deep/40 transition-all shadow-sm group"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400 mb-3">
              <span className="px-3 py-1 rounded-full bg-cadence-deep/10 text-cadence-deep font-bold border border-cadence-deep/20">
                {post.category}
              </span>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{post.readingTime}</span>
                </span>
                <span>•</span>
                <span>{post.date}</span>
              </div>
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-neutral-50 group-hover:text-cadence-deep transition-colors mt-2">
              <Link href={`/blog/${post.slug}`}>{post.title}</Link>
            </h2>

            <p className="text-base text-neutral-600 dark:text-neutral-300 mt-4 leading-relaxed">
              {post.excerpt}
            </p>

            <div className="mt-6 pt-6 border-t dark:border-neutral-800 border-neutral-100 flex items-center justify-between">
              <span className="text-xs text-neutral-500 font-medium">
                By {post.author}
              </span>
              <Link
                href={`/blog/${post.slug}`}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-cadence-deep group-hover:translate-x-1 transition-transform"
              >
                <span>Read Article</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

