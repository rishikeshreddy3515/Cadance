import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BestSlotRequestSchema,
  ReplanRequestSchema,
  AskRequestSchema,
  BestSlotOutputSchema,
  ReplanOutputSchema,
  AskOutputSchema,
  resolveModelOrder,
  executeWithModelFallback,
  DEFAULT_PRIMARY_MODEL,
  DEFAULT_FALLBACK_MODELS,
  type FetchFn,
} from '../utils/aiSchemas.ts';

const mockDerivedRoutine = {
  wakeTime: '06:30',
  sleepTime: '22:30',
  morningPeak: { start: '08:30', end: '11:00' },
  slump: { start: '13:00', end: '15:30' },
  secondWind: { start: '16:30', end: '18:00' },
  caffeineCutoff: '14:00',
  windDownTime: '21:30',
};

// ============================================================================
// 1. Inbound Zod Schema Validation & Input Capping Tests
// ============================================================================

test('Zod Schema: BestSlotRequestSchema validates correct payload', () => {
  const valid = {
    action: 'best_slot',
    taskTitle: 'Quarterly financial analysis',
    category: 'deep_work',
    durationMinutes: 90,
    currentDate: '2026-11-04',
    derivedRoutine: mockDerivedRoutine,
    existingSlots: [{ title: 'Morning standup', startTime: '09:00', endTime: '09:30' }],
  };

  const parsed = BestSlotRequestSchema.safeParse(valid);
  assert.equal(parsed.success, true);
});

test('Zod Schema: BestSlotRequestSchema enforces capped input size on taskTitle (max 120)', () => {
  const overlongTitle = 'A'.repeat(121);
  const invalid = {
    action: 'best_slot',
    taskTitle: overlongTitle,
    category: 'deep_work',
    durationMinutes: 45,
    derivedRoutine: mockDerivedRoutine,
  };

  const parsed = BestSlotRequestSchema.safeParse(invalid);
  assert.equal(parsed.success, false);
});

test('Zod Schema: BestSlotRequestSchema caps existingSlots to maximum 30 items', () => {
  const excessiveSlots = Array.from({ length: 31 }, (_, i) => ({
    title: `Task ${i}`,
    startTime: '10:00',
    endTime: '10:30',
  }));

  const invalid = {
    action: 'best_slot',
    taskTitle: 'Email triage',
    category: 'administration',
    durationMinutes: 30,
    derivedRoutine: mockDerivedRoutine,
    existingSlots: excessiveSlots,
  };

  const parsed = BestSlotRequestSchema.safeParse(invalid);
  assert.equal(parsed.success, false);
});

test('Zod Schema: ReplanRequestSchema validates correct payload and caps triggerReason (max 200)', () => {
  const valid = {
    action: 'replan',
    triggerReason: 'Product sprint retro ran 35 minutes over schedule',
    overdueMinutes: 35,
    derivedRoutine: mockDerivedRoutine,
    remainingSchedule: [
      { id: 't1', title: 'Code review', scheduledStartTime: '14:00', durationMinutes: 45 },
    ],
  };

  const parsedValid = ReplanRequestSchema.safeParse(valid);
  assert.equal(parsedValid.success, true);

  const overlongReason = 'R'.repeat(201);
  const invalid = { ...valid, triggerReason: overlongReason };
  const parsedInvalid = ReplanRequestSchema.safeParse(invalid);
  assert.equal(parsedInvalid.success, false);
});

test('Zod Schema: AskRequestSchema accepts either prompt or userPrompt and rejects empty input', () => {
  const validPrompt = {
    action: 'ask',
    prompt: 'Move my deep work session to tomorrow morning',
    derivedRoutine: mockDerivedRoutine,
    existingTasks: [],
  };
  assert.equal(AskRequestSchema.safeParse(validPrompt).success, true);

  const validUserPrompt = {
    action: 'ask',
    userPrompt: 'Schedule 30 mins of inbox catchup',
    derivedRoutine: mockDerivedRoutine,
    existingTasks: [],
  };
  assert.equal(AskRequestSchema.safeParse(validUserPrompt).success, true);

  const emptyPrompt = {
    action: 'ask',
    prompt: '   ',
    derivedRoutine: mockDerivedRoutine,
    existingTasks: [],
  };
  assert.equal(AskRequestSchema.safeParse(emptyPrompt).success, false);
});

// ============================================================================
// 2. Outbound Zod Output Schema Validation Tests
// ============================================================================

test('Zod Schema: BestSlotOutputSchema validates well-formed model output and rejects malformed format', () => {
  const validOutput = {
    suggested_start_time: '08:45',
    suggested_end_time: '10:15',
    reason: 'Positioned inside your morning cortisol peak for high alertness.',
  };
  assert.equal(BestSlotOutputSchema.safeParse(validOutput).success, true);

  const malformedOutput = {
    suggested_start_time: '8:45 AM', // Invalid 24hr HH:MM regex
    reason: 'Some reason',
  };
  assert.equal(BestSlotOutputSchema.safeParse(malformedOutput).success, false);
});

test('Zod Schema: ReplanOutputSchema validates suggested_changes structure', () => {
  const validOutput = {
    headline: 'Retro ran 30 min over',
    overdueText: '30 min over',
    suggested_changes: [
      {
        taskId: 'task-99',
        title: 'Review PR',
        originalStartTime: '13:30',
        newStartTime: '14:00',
        reason: 'Shifted within afternoon slump',
        indicator: 'slump',
        category: 'administration',
      },
    ],
  };
  assert.equal(ReplanOutputSchema.safeParse(validOutput).success, true);
});

test('Zod Schema: AskOutputSchema validates actionType and payload unions', () => {
  const validAction = {
    actionType: 'CREATE_TASK',
    message: 'Added Deep Work at 09:00',
    createTaskData: {
      title: 'Write technical spec',
      durationMinutes: 60,
      category: 'deep_work',
      suggestedStartTime: '09:00',
      priority: 'high',
    },
  };
  assert.equal(AskOutputSchema.safeParse(validAction).success, true);
});

// ============================================================================
// 3. Model Ordering & Cascading Fallback Tests
// ============================================================================

test('Model Fallback: resolveModelOrder uses GEMINI_MODEL env and defaults gracefully', () => {
  // Default configuration
  const defaultOrder = resolveModelOrder();
  assert.equal(defaultOrder[0], DEFAULT_PRIMARY_MODEL);
  assert.deepEqual(defaultOrder.slice(1), DEFAULT_FALLBACK_MODELS);

  // Custom GEMINI_MODEL
  const customPrimary = resolveModelOrder('gemini-2.0-flash');
  assert.equal(customPrimary[0], 'gemini-2.0-flash');
  // Deduplicates if primary is in default fallbacks
  assert.equal(new Set(customPrimary).size, customPrimary.length);

  // Custom GEMINI_MODEL_FALLBACKS
  const customFallbacks = resolveModelOrder('gemini-2.5-flash', 'gemini-1.5-flash, gemini-1.5-pro');
  assert.deepEqual(customFallbacks, ['gemini-2.5-flash', 'gemini-1.5-flash', 'gemini-1.5-pro']);
});

test('Model Fallback: executeWithModelFallback passes key in request header and never in URL', async () => {
  const testApiKey = 'SECRET_TEST_API_KEY_12345';
  const models = ['gemini-2.5-flash'];

  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};

  const mockFetch: FetchFn = async (url, init) => {
    capturedUrl = url;
    capturedHeaders = init.headers;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }),
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{}' }] } }] }),
    };
  };

  const result = await executeWithModelFallback(models, testApiKey, { contents: [] }, mockFetch);

  assert.equal(result.successfulModel, 'gemini-2.5-flash');
  // Verify API key is NOT in the URL
  assert.ok(!capturedUrl.includes('key='), 'URL must not contain API key parameter');
  assert.ok(!capturedUrl.includes(testApiKey), 'URL must not contain plaintext API key');
  // Verify API key is strictly in the header
  assert.equal(capturedHeaders['x-goog-api-key'], testApiKey, 'Header x-goog-api-key must match API key');
});

test('Model Fallback: cascades to next model on 404 Model Not Found', async () => {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  const testApiKey = 'SECRET_KEY_MOCK';

  const attemptedModels: string[] = [];

  const mockFetch: FetchFn = async (url) => {
    if (url.includes('gemini-2.5-flash')) {
      attemptedModels.push('gemini-2.5-flash');
      return {
        ok: false,
        status: 404,
        text: async () => JSON.stringify({ error: { message: 'models/gemini-2.5-flash is not found' } }),
        json: async () => ({ error: { message: 'models/gemini-2.5-flash is not found' } }),
      };
    }

    if (url.includes('gemini-2.0-flash')) {
      attemptedModels.push('gemini-2.0-flash');
      return {
        ok: true,
        status: 200,
        text: async () => '{"suggested_start_time": "09:00", "reason": "peak focus"}',
        json: async () => ({ suggested_start_time: '09:00', reason: 'peak focus' }),
      };
    }

    throw new Error('Should not reach third model');
  };

  const result = await executeWithModelFallback(models, testApiKey, {}, mockFetch);

  assert.equal(result.successfulModel, 'gemini-2.0-flash');
  assert.deepEqual(attemptedModels, ['gemini-2.5-flash', 'gemini-2.0-flash']);
  assert.equal(result.attempts.length, 2);
  assert.equal(result.attempts[0].status, 404);
  assert.equal(result.attempts[1].status, 200);
});

test('Model Fallback: throws error if all fallback candidates fail', async () => {
  const models = ['model-a', 'model-b'];
  const mockFetch: FetchFn = async () => ({
    ok: false,
    status: 404,
    text: async () => 'Model not found',
    json: async () => ({ error: 'not found' }),
  });

  await assert.rejects(
    async () => {
      await executeWithModelFallback(models, 'key', {}, mockFetch);
    },
    {
      message: /Gemini API error on model model-b/,
    }
  );
});
