'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, ArrowRight, Activity } from 'lucide-react';
import { ThemeToggle } from '../theme/ThemeToggle';

const navLinks = [
  { href: '/how-it-works', label: 'How it works' },
  { href: '/science', label: 'The Science' },
  { href: '/for-students', label: 'For Students' },
  { href: '/for-professionals', label: 'For Professionals' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/blog', label: 'Blog' },
];

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 backdrop-blur-md bg-opacity-80 transition-colors border-b dark:bg-moonlight-bg/85 dark:border-moonlight-border bg-daylight-bg/85 border-daylight-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 md:h-20">
          {/* Logo */}
          <Link
            href="/"
            className="flex items-center gap-2.5 group focus-visible:rounded-lg"
            aria-label="Cadence - Home"
          >
            <div className="w-9 h-9 rounded-xl bg-cadence-deep/15 border border-cadence-deep/30 flex items-center justify-center transition-transform group-hover:scale-105">
              <Activity className="w-5 h-5 text-cadence-deep animate-pulse" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50 group-hover:text-cadence-deep transition-colors">
                Cadence
              </span>
              <span className="text-[10px] tracking-wider uppercase font-semibold text-neutral-500 dark:text-neutral-400 -mt-1">
                Circadian Flow
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1 xl:gap-2" aria-label="Main navigation">
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-cadence-deep bg-cadence-deep/10 font-semibold'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-500/10'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Desktop Actions */}
          <div className="hidden sm:flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/waitlist"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 transition-all shadow-sm hover:shadow active:scale-95"
            >
              <span>Get Android Beta</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          {/* Mobile Menu Button & Toggle */}
          <div className="flex items-center gap-2 sm:hidden">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-b dark:bg-moonlight-surface dark:border-moonlight-border bg-daylight-surface border-daylight-border px-4 pt-3 pb-6 space-y-3">
          <nav className="flex flex-col space-y-1">
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`px-3 py-2 rounded-lg text-base font-medium transition-colors ${
                    isActive
                      ? 'text-cadence-deep bg-cadence-deep/10 font-semibold'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-500/10'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="pt-2 border-t dark:border-neutral-800 border-neutral-200 flex flex-col gap-2">
            <Link
              href="/waitlist"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full text-center py-2.5 px-4 rounded-xl text-sm font-semibold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 transition-all"
            >
              Join Android Beta Waitlist
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

