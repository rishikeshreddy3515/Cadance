import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';

// Server-side Zod validation schema
const waitlistSchema = z.object({
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email({ message: 'Please enter a valid email address' })
    .max(255, { message: 'Email address too long' }),
  role: z.enum(['student', 'professional', 'business_owner', 'other']).optional(),
  website_url: z.string().optional(), // Honeypot field
});

// Simple sliding window in-memory rate limiter per IP (5 requests / 60s)
const ipRequestHistory = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = ipRequestHistory.get(ip) || [];

  // Filter out timestamps outside the active window
  const activeTimestamps = timestamps.filter((time) => now - time < RATE_LIMIT_WINDOW_MS);

  if (activeTimestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    return true;
  }

  activeTimestamps.push(now);
  ipRequestHistory.set(ip, activeTimestamps);

  // Periodic cleanup to avoid memory leak
  if (ipRequestHistory.size > 5000) {
    for (const [key, times] of ipRequestHistory.entries()) {
      if (times.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) {
        ipRequestHistory.delete(key);
      }
    }
  }

  return false;
}

export async function POST(req: NextRequest) {
  try {
    // 1. Rate limiting check
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      req.headers.get('x-real-ip') ||
      '127.0.0.1';

    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a minute before trying again.' },
        { status: 429 }
      );
    }

    // 2. Parse body & Zod validation
    const body = await req.json();
    const result = waitlistSchema.safeParse(body);

    if (!result.success) {
      const errorMsg = result.error.issues[0]?.message || 'Invalid form input';
      return NextResponse.json({ error: errorMsg }, { status: 400 });
    }

    const { email, role, website_url } = result.data;

    // 3. Honeypot check: if bot filled this field, return fake success without database insert
    if (website_url && website_url.trim().length > 0) {
      return NextResponse.json({
        success: true,
        message: 'You have been added to the waitlist.',
      });
    }

    // 4. Server-only Supabase Environment Configuration
    const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      console.warn(
        '[Waitlist API] Supabase environment variables missing (SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY). Storing in local log simulation.'
      );
      // In development or when credentials are not yet configured, gracefully succeed
      return NextResponse.json({
        success: true,
        message: 'Successfully registered for the Android Beta!',
        mock: true,
      });
    }

    // Create server-side authenticated client with Service Role Key
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // 5. Insert into public.waitlist
    const { error: insertError } = await supabaseAdmin.from('waitlist').insert([
      {
        email,
        role: role || 'professional',
        created_at: new Date().toISOString(),
      },
    ]);

    if (insertError) {
      // Check for Postgres unique constraint violation (code 23505)
      if (insertError.code === '23505' || insertError.message.includes('unique')) {
        return NextResponse.json({
          success: true,
          message: 'You are already registered on the waitlist! We will reach out as soon as the next beta round opens.',
        });
      }

      console.error('[Waitlist API Error]:', insertError);
      return NextResponse.json(
        { error: 'Failed to record entry. Please try again later.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'You are on the list! We will notify you the moment the Android beta launches on Google Play.',
    });
  } catch (err: unknown) {
    console.error('[Waitlist API Unexpected Exception]:', err);
    return NextResponse.json(
      { error: 'An unexpected error occurred. Please try again later.' },
      { status: 500 }
    );
  }
}

