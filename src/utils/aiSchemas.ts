import { z } from 'zod';

// ============================================================================
// 1. Zod Schemas for Inbound Input Validation (Strict Capping)
// ============================================================================

export const DerivedRoutineSchema = z.object({
  wakeTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).default('06:30'),
  sleepTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).default('22:30'),
  morningPeak: z.object({
    start: z.string(),
    end: z.string(),
  }),
  slump: z.object({
    start: z.string(),
    end: z.string(),
  }),
  secondWind: z.object({
    start: z.string(),
    end: z.string(),
  }),
  caffeineCutoff: z.string().default('14:00'),
  windDownTime: z.string().default('21:30'),
});

export const MinimizedTaskSlotSchema = z.object({
  title: z.string().max(120),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  category: z.string().optional(),
});

export const BestSlotRequestSchema = z.object({
  action: z.literal('best_slot'),
  taskTitle: z.string().min(1).max(120),
  category: z.enum([
    'deep_work',
    'creative_work',
    'learning',
    'exercise',
    'recovery',
    'meals',
    'administration',
    'personal',
  ]),
  durationMinutes: z.number().int().min(5).max(480),
  currentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  derivedRoutine: DerivedRoutineSchema,
  existingSlots: z.array(MinimizedTaskSlotSchema).max(30).default([]),
});

export const ReplanRequestSchema = z.object({
  action: z.literal('replan'),
  triggerReason: z.string().min(1).max(200),
  overdueMinutes: z.number().int().min(1).max(360),
  currentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  derivedRoutine: DerivedRoutineSchema,
  remainingSchedule: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().max(120),
        category: z.string().optional(),
        scheduledStartTime: z.string().optional(),
        scheduledEndTime: z.string().optional(),
        durationMinutes: z.number().optional(),
        priority: z.string().optional(),
      })
    )
    .max(30),
});

export const AskRequestSchema = z
  .object({
    action: z.enum(['ask', 'command']),
    prompt: z.string().min(1).max(500).optional(),
    userPrompt: z.string().min(1).max(500).optional(),
    derivedRoutine: DerivedRoutineSchema,
    existingTasks: z
      .array(
        z.object({
          id: z.string().optional(),
          title: z.string().max(120),
          time: z.string().optional(),
          category: z.string().optional(),
        })
      )
      .max(30)
      .default([]),
  })
  .refine((data) => Boolean((data.prompt && data.prompt.trim()) || (data.userPrompt && data.userPrompt.trim())), {
    message: 'Either prompt or userPrompt must be provided and non-empty',
  });

export const RequestPayloadSchema = z.union([
  BestSlotRequestSchema,
  ReplanRequestSchema,
  AskRequestSchema,
]);

// ============================================================================
// 2. Zod Schemas for Output Validation
// ============================================================================

export const BestSlotOutputSchema = z.object({
  suggested_start_time: z.string().regex(/^\d{2}:\d{2}$/),
  suggested_end_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  reason: z.string().min(1).max(300),
});

export const ReplanOutputSchema = z.object({
  headline: z.string().max(200),
  overdueText: z.string().max(100),
  suggested_changes: z.array(
    z.object({
      taskId: z.string().optional(),
      title: z.string().max(120),
      originalStartTime: z.string(),
      newStartTime: z.string(),
      reason: z.string().max(300),
      category: z.string().optional(),
      indicator: z.enum(['peak', 'slump', 'meal', 'caffeineCutoff', 'secondWind']),
    })
  ),
});

export const AskOutputSchema = z.object({
  actionType: z.enum(['CREATE_TASK', 'RESCHEDULE_TASK', 'REPLAN', 'GENERAL_ADVICE']),
  message: z.string().max(500),
  createTaskData: z
    .object({
      title: z.string().max(120),
      durationMinutes: z.number().int().min(5).max(480),
      category: z.string(),
      suggestedStartTime: z.string(),
      priority: z.enum(['urgent', 'high', 'medium', 'low']).optional(),
    })
    .optional(),
  rescheduleData: z
    .object({
      taskQuery: z.string().max(120),
      shiftMinutes: z.number().int(),
    })
    .optional(),
  replanReason: z.string().max(200).optional(),
});

// ============================================================================
// 3. Model Ordering & Fallback Resolution Logic
// ============================================================================

export const DEFAULT_PRIMARY_MODEL = 'gemini-2.5-flash';
export const DEFAULT_FALLBACK_MODELS = ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'];

/**
 * Resolves an ordered list of Gemini model candidates without duplicates.
 */
export function resolveModelOrder(primaryModelEnv?: string, fallbackModelsEnv?: string): string[] {
  const primary = (primaryModelEnv && primaryModelEnv.trim()) || DEFAULT_PRIMARY_MODEL;
  const fallbacks = fallbackModelsEnv
    ? fallbackModelsEnv
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean)
    : DEFAULT_FALLBACK_MODELS;

  return [...new Set([primary, ...fallbacks])];
}

/**
 * Strips markdown fences if present
 */
export function cleanJsonText(rawText: string): string {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  return cleaned;
}

export interface ModelCallAttempt {
  model: string;
  url: string;
  headers: Record<string, string>;
  status?: number;
  error?: string;
}

export type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: () => Promise<any>;
}>;

/**
 * Simulates or executes the multi-model cascading fallback logic.
 * Calls models in order until one succeeds, retrying on 404 or "model not found".
 */
export async function executeWithModelFallback(
  models: string[],
  apiKey: string,
  payload: any,
  fetchFn: FetchFn
): Promise<{ successfulModel: string; rawResponse: string; attempts: ModelCallAttempt[] }> {
  const attempts: ModelCallAttempt[] = [];

  for (const model of models) {
    // Note: API key is passed in the header, NEVER in the URL
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const headers = {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    };

    const attempt: ModelCallAttempt = { model, url, headers };

    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      attempt.status = res.status;
      attempts.push(attempt);

      if (res.ok) {
        const text = await res.text();
        return { successfulModel: model, rawResponse: text, attempts };
      }

      const errText = await res.text();
      attempt.error = errText;

      // Check if candidate failed due to 404 Not Found or model unavailable
      const isNotFound = res.status === 404 || errText.toLowerCase().includes('not found') || res.status === 503;
      if (isNotFound && models.indexOf(model) < models.length - 1) {
        // Continue to next fallback model
        continue;
      }

      throw new Error(`Gemini API error on model ${model} (HTTP ${res.status}): ${errText}`);
    } catch (err: any) {
      if (!attempt.error) {
        attempt.error = err.message;
        attempts.push(attempt);
      }
      if (models.indexOf(model) < models.length - 1) {
        continue;
      }
      throw err;
    }
  }

  throw new Error('All model candidates failed');
}
