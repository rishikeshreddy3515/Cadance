import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { blogPosts } from '@/content/blog/posts';
import { ArrowLeft, Clock, Calendar, Sparkles, ShieldCheck } from 'lucide-react';

interface BlogPostPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return blogPosts.map((post) => ({
    slug: post.slug,
  }));
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const resolved = await params;
  const post = blogPosts.find((p) => p.slug === resolved.slug);

  if (!post) {
    return { title: 'Post Not Found' };
  }

  return {
    title: `${post.title} | Cadence Blog`,
    description: post.excerpt,
    openGraph: {
      title: post.title,
      description: post.excerpt,
      type: 'article',
      publishedTime: post.date,
      authors: [post.author],
    },
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const resolved = await params;
  const post = blogPosts.find((p) => p.slug === resolved.slug);

  if (!post) {
    notFound();
  }

  return (
    <article className="py-12 md:py-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
      {/* Back button */}
      <div className="mb-8">
        <Link
          href="/blog"
          className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-500 hover:text-cadence-deep transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to All Articles</span>
        </Link>
      </div>

      {/* Header */}
      <header className="space-y-4 pb-8 border-b dark:border-neutral-800 border-neutral-200">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cadence-deep">
          <span>{post.category}</span>
        </div>

        <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-neutral-900 dark:text-neutral-50 leading-tight">
          {post.title}
        </h1>

        <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400 pt-2">
          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
            {post.author}
          </span>
          <span>•</span>
          <span className="flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            <span>{post.date}</span>
          </span>
          <span>•</span>
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>{post.readingTime}</span>
          </span>
        </div>
      </header>

      {/* Article Body */}
      <div className="py-10 space-y-6 text-base sm:text-lg text-neutral-700 dark:text-neutral-300 leading-relaxed font-sans">
        {post.content.map((paragraph, idx) => (
          <p key={idx} className="leading-relaxed">
            {paragraph}
          </p>
        ))}
      </div>

      {/* Non-Medical Advisory Box */}
      <div className="p-6 rounded-2xl dark:bg-moonlight-surfaceMuted bg-daylight-surfaceMuted border dark:border-neutral-800 border-neutral-200 flex items-start gap-3 text-xs text-neutral-600 dark:text-neutral-400">
        <ShieldCheck className="w-5 h-5 text-cadence-deep shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-neutral-900 dark:text-neutral-200 font-semibold">Educational Note:</strong>{' '}
          Cadence blog articles synthesize general principles of human chronobiology and task management. They do not constitute medical, psychological, or clinical sleep advice.
        </p>
      </div>

      {/* Bottom CTA */}
      <div className="mt-12 pt-8 border-t dark:border-neutral-800 border-neutral-200 text-center">
        <h3 className="text-xl font-bold text-neutral-900 dark:text-neutral-50 mb-2">
          Experience circadian scheduling on your Android device
        </h3>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">
          Cadence places your deep work in peak focus and clears your afternoon dip.
        </p>
        <Link
          href="/waitlist"
          className="inline-flex items-center gap-2 px-8 py-3.5 rounded-xl font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all"
        >
          <span>Join the Free Beta</span>
        </Link>
      </div>
    </article>
  );
}

