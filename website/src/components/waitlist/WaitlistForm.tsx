'use client';

import React, { useState } from 'react';
import { Mail, CheckCircle2, AlertCircle, Loader2, Sparkles, ArrowRight } from 'lucide-react';

interface WaitlistFormProps {
  className?: string;
}

export function WaitlistForm({ className = '' }: WaitlistFormProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'student' | 'professional' | 'business_owner' | 'other'>('professional');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !email.includes('@')) {
      setStatus('error');
      setMessage('Please enter a valid email address.');
      return;
    }

    setStatus('loading');
    setMessage('');

    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          role,
          website_url: honeypot, // Honeypot field
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setStatus('error');
        setMessage(data.error || 'Something went wrong. Please try again.');
        return;
      }

      setStatus('success');
      setMessage(data.message || 'You are on the list! We will notify you the moment the Android beta APK and Google Play build launch.');
      setEmail('');
    } catch {
      setStatus('error');
      setMessage('Network error. Please try again in a moment.');
    }
  };

  if (status === 'success') {
    return (
      <div className={`p-7 rounded-3xl dark:bg-emerald-950/20 bg-emerald-50 border border-emerald-500/30 text-center space-y-3 ${className}`}>
        <div className="w-12 h-12 rounded-2xl bg-cadence-deep/20 text-cadence-deep border border-cadence-deep/40 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h4 className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
          You’re on the Android Beta list!
        </h4>
        <p className="text-sm text-neutral-600 dark:text-neutral-300 max-w-md mx-auto leading-relaxed">
          {message}
        </p>
        <div className="pt-2 text-xs text-neutral-500 dark:text-neutral-400">
          Google Play access instructions will be sent to your inbox soon.
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={`space-y-4 ${className}`}>
      {/* Honeypot field for bot detection (must remain hidden from human users) */}
      <div style={{ display: 'none' }} aria-hidden="true">
        <label htmlFor="website_url">Do not fill this out if human</label>
        <input
          id="website_url"
          type="text"
          name="website_url"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        {/* Email Input */}
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-400">
            <Mail className="w-4 h-4" />
          </div>
          <input
            type="email"
            required
            placeholder="Enter your email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={status === 'loading'}
            aria-label="Email Address for Android Beta"
            className="w-full pl-10 pr-4 py-3.5 rounded-xl border dark:border-neutral-800 border-neutral-300 dark:bg-moonlight-surface bg-white text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-cadence-deep/50 text-sm transition-all"
          />
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={status === 'loading'}
          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-bold text-neutral-950 bg-cadence-deep hover:bg-emerald-400 shadow transition-all active:scale-95 disabled:opacity-60 whitespace-nowrap text-sm cursor-pointer"
        >
          {status === 'loading' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Joining...</span>
            </>
          ) : (
            <>
              <span>Join Waitlist</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>

      {/* Role Picker (Optional Segment) */}
      <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 pt-1">
        <span>I am primarily a:</span>
        <div className="flex gap-2">
          {(
            [
              { id: 'professional', label: 'Professional' },
              { id: 'student', label: 'Student' },
              { id: 'business_owner', label: 'Founder' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRole(r.id)}
              className={`px-2.5 py-1 rounded-lg transition-colors border ${
                role === r.id
                  ? 'bg-cadence-deep/15 text-cadence-deep border-cadence-deep/40 font-semibold'
                  : 'bg-transparent border-transparent hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Error Message */}
      {status === 'error' && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Play Store status note */}
      <div className="flex items-center justify-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 pt-2 text-center">
        <Sparkles className="w-3.5 h-3.5 text-cadence-deep" />
        <span>Android first — Google Play link coming soon (link: [PLAY_STORE_URL])</span>
      </div>
    </form>
  );
}

