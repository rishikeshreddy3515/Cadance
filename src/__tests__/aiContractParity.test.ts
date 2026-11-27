import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_PRIMARY_MODEL,
  DEFAULT_FALLBACK_MODELS,
  BestSlotOutputSchema,
  ReplanOutputSchema,
  AskOutputSchema,
} from '../utils/aiSchemas.ts';
import { invokeAiScheduleEdgeFunctionDetailed } from '../services/aiScheduler.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

test('AI Contract Parity: client and Edge Function share single _shared/aiContract.ts source of truth', () => {
  const clientSchemasSrc = fs.readFileSync(path.join(ROOT, 'src', 'utils', 'aiSchemas.ts'), 'utf8');
  const edgeIndexSrc = fs.readFileSync(
    path.join(ROOT, 'supabase', 'functions', 'ai-schedule', 'index.ts'),
    'utf8'
  );
  const denoJson = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'ai-schedule', 'deno.json'), 'utf8')
  );
  const envExampleSrc = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');

  assert.ok(clientSchemasSrc.includes("_shared/aiContract.ts"), 'Client must re-export from _shared/aiContract.ts');
  assert.ok(edgeIndexSrc.includes("_shared/aiContract.ts"), 'Edge Function must import from _shared/aiContract.ts');
  assert.equal(denoJson.imports.zod, 'npm:zod@4.6.7', 'Edge Function Deno zod version must align with app');

  // Ensure deprecated Zod v3 .format() / .errors are not left inside Edge Function
  assert.ok(!edgeIndexSrc.includes('.error.format()'), 'Edge Function must use portable formatZodIssues');
  assert.ok(!edgeIndexSrc.includes('.error.errors'), 'Edge Function must not use Zod v3-only .errors');

  // Ensure retired or invalid model names are absent across live contract + env docs
  for (const retired of ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash', 'gemini-3-flash"']) {
    assert.ok(!envExampleSrc.includes(retired), `.env.example must not reference ${retired}`);
  }
  assert.equal(DEFAULT_PRIMARY_MODEL, 'gemini-3.8-flash');
  assert.ok(envExampleSrc.includes(DEFAULT_PRIMARY_MODEL));
  for (const fb of DEFAULT_FALLBACK_MODELS) {
    assert.ok(envExampleSrc.includes(fb), `.env.example must document fallback model ${fb}`);
  }
});

test('AI Client Error Handling: 429 rate limit aborts retries immediately with clear quota notice', async () => {
  let invokeCalls = 0;
  const mockSupabase = {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 'valid-jwt', user: { id: 'user-123' } } },
      }),
    },
    functions: {
      invoke: async () => {
        invokeCalls++;
        return {
          data: {
            success: false,
            code: 'RATE_LIMIT_EXCEEDED',
            error: 'Daily AI scheduling limit reached',
          },
          error: { context: { status: 429 }, message: 'Too many requests' },
        };
      },
    },
  };

  const result = await invokeAiScheduleEdgeFunctionDetailed(
    {
      action: 'best_slot',
      taskTitle: 'Quarterly Planning',
      category: 'deep_work',
      durationMinutes: 60,
      derivedRoutine: {
        wakeTime: '06:30',
        sleepTime: '22:30',
        morningPeak: { start: '08:30', end: '11:30' },
        slump: { start: '13:00', end: '15:00' },
        secondWind: { start: '16:30', end: '18:30' },
        caffeineCutoff: '14:00',
        windDownTime: '21:30',
      },
      existingSlots: [],
    },
    1,
    5000,
    mockSupabase
  );

  assert.equal(invokeCalls, 1, '429 rate limit must NOT trigger retry backoff');
  assert.equal(result.data, null);
  assert.equal(result.errorCode, 'RATE_LIMIT_EXCEEDED');
  assert.ok(result.notice?.includes('Daily Cadence AI quota reached'));
});

test('AI Client Error Handling: timeout falls back immediately without duplicate retry calls', async () => {
  let invokeCalls = 0;
  const mockSupabase = {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 'valid-jwt', user: { id: 'user-123' } } },
      }),
    },
    functions: {
      invoke: async () => {
        invokeCalls++;
        return {
          data: null,
          error: { context: { status: 504 }, message: 'Gateway timeout' },
        };
      },
    },
  };

  const result = await invokeAiScheduleEdgeFunctionDetailed(
    {
      action: 'best_slot',
      taskTitle: 'Deep work check',
      category: 'deep_work',
      durationMinutes: 45,
      derivedRoutine: {
        wakeTime: '06:30',
        sleepTime: '22:30',
        morningPeak: { start: '08:30', end: '11:00' },
        slump: { start: '13:00', end: '15:30' },
        secondWind: { start: '16:30', end: '18:00' },
        caffeineCutoff: '14:00',
        windDownTime: '21:30',
      },
      existingSlots: [],
    },
    1,
    5000,
    mockSupabase
  );

  assert.equal(invokeCalls, 1, 'Timeout must NOT trigger duplicate Edge Function retry');
  assert.equal(result.data, null);
  assert.equal(result.errorCode, 'TIMEOUT');
});

test('AI Output Contract: client validates output shapes before accepting AI results', () => {
  assert.equal(
    BestSlotOutputSchema.safeParse({
      suggested_start_time: '09:00',
      suggested_end_time: '10:00',
      reason: 'Peak window',
    }).success,
    true
  );
  assert.equal(
    ReplanOutputSchema.safeParse({
      headline: 'Late standup',
      overdueText: '15 min over',
      suggested_changes: [],
    }).success,
    true
  );
  assert.equal(
    AskOutputSchema.safeParse({
      actionType: 'GENERAL_ADVICE',
      message: 'Morning focus peak is active.',
    }).success,
    true
  );
});
