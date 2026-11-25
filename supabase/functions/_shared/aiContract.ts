import { z } from 'zod';

// ============================================================================
// 1. Canonical Active Gemini Models (Verified against ai.google.dev, Nov 2026)
//    Note: gemini-2.0-flash was shut down June 1, 2026; gemini-2.5-flash is
//    deprecated and auto-reroutes December 1, 2026.
// ============================================================================

export const DEFAULT_PRIMARY_MODEL = 'gemini-3.8-flash';
export const DEFAULT_FALLBACK_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
] as const;

export type AiErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'UNAUTHORIZED'
  | 'MODEL_UNAVAILABLE'
  | 'API_QUOTA_EXCEEDED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'RATE_LIMIT_UNAVAILABLE'
  | 'NETWORK_FAILURE'
  | 'INVALID_RESPONSE'
  | 'SERVER_ERROR'
  | 'TIMEOUT';

// ============================================================================
// 2. Shared Zod Schemas (Zod v4/v3 portable, zero PII, strict bounds)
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
  .refine(
    (data) => Boolean((data.prompt && data.prompt.trim()) || (data.userPrompt && data.userPrompt.trim())),
    {
      message: 'Either prompt or userPrompt must be provided and non-empty',
    }
  );

export const RequestPayloadSchema = z.union([
  BestSlotRequestSchema,
  ReplanRequestSchema,
  AskRequestSchema,
]);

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
// 3. Shared Utilities (Zod Error Formatting, Sanitization & Model Fallback)
// ============================================================================

export function formatZodIssues(error: { issues?: { path: (string | number | symbol)[]; message: string }[] }): {
  path: string;
  message: string;
}[] {
  return (error.issues || []).map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

/**
 * Neutralizes control sequences and prompt-delimiter characters in untrusted user labels
 * before embedding inside structured LLM data sections.
 */
export function sanitizePromptText(input: string | undefined | null, maxLen = 120): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/[\r\n\t\x00-\x1F\x7F]/g, ' ')
    .replace(/[<>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function resolveModelOrder(primaryModelEnv?: string, fallbackModelsEnv?: string): string[] {
  const primary = (primaryModelEnv && primaryModelEnv.trim()) || DEFAULT_PRIMARY_MODEL;
  const fallbacks = fallbackModelsEnv
    ? fallbackModelsEnv
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean)
    : [...DEFAULT_FALLBACK_MODELS];

  return [...new Set([primary, ...fallbacks])];
}

export function cleanJsonText(rawText: string): string {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  return cleaned;
}

export class AiServiceError extends Error {
  code: AiErrorCode;
  httpStatus: number;

  constructor(code: AiErrorCode, message: string, httpStatus = 502) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface ModelCallAttempt {
  model: string;
  url: string;
  headers: Record<string, string>;
  status?: number;
  error?: string;
}

export type FetchFn = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }
) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: () => Promise<any>;
}>;

/**
 * Invokes Google Gemini models in ordered fallback sequence.
 * Passes API key strictly in the `x-goog-api-key` header (never URL).
 * Stops immediately on non-retryable auth/quota errors (401/403/429); cascades on 404/503/timeout.
 */
export async function executeWithModelFallback(
  models: string[],
  apiKey: string,
  payload: any,
  fetchFn: FetchFn,
  timeoutMs = 10_000
): Promise<{ successfulModel: string; rawResponse: string; attempts: ModelCallAttempt[] }> {
  if (!apiKey || !apiKey.trim()) {
    throw new AiServiceError('MISSING_API_KEY', 'Gemini API key is not configured on the server.', 500);
  }

  const attempts: ModelCallAttempt[] = [];
  let lastError: AiServiceError | null = null;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const hasMoreCandidates = i < models.length - 1;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const headers = {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    };
    const attempt: ModelCallAttempt = { model, url, headers };
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller?.signal,
      });
      if (timer) clearTimeout(timer);

      attempt.status = res.status;
      attempts.push(attempt);

      if (res.ok) {
        const text = await res.text();
        return { successfulModel: model, rawResponse: text, attempts };
      }

      const errText = await res.text();
      attempt.error = `HTTP ${res.status}`;

      if (res.status === 401 || res.status === 403) {
        throw new AiServiceError('INVALID_API_KEY', `Gemini authentication failed on model ${model}`, 502);
      }
      if (res.status === 429) {
        throw new AiServiceError('API_QUOTA_EXCEEDED', `Gemini API quota exceeded on model ${model}`, 429);
      }

      const isRetryableModelErr =
        res.status === 404 ||
        res.status === 503 ||
        errText.toLowerCase().includes('not found');

      if (isRetryableModelErr) {
        lastError = new AiServiceError(
          'MODEL_UNAVAILABLE',
          `Gemini API error on model ${model} (HTTP ${res.status}): ${errText.slice(0, 180)}`,
          503
        );
        if (hasMoreCandidates) continue;
        throw lastError;
      }

      throw new AiServiceError(
        'SERVER_ERROR',
        `Gemini API error on model ${model} (HTTP ${res.status}): ${errText.slice(0, 180)}`,
        502
      );
    } catch (err: any) {
      if (timer) clearTimeout(timer);
      if (err instanceof AiServiceError) {
        if (!attempt.error) {
          attempt.error = err.code;
          attempts.push(attempt);
        }
        if (err.code === 'INVALID_API_KEY' || err.code === 'API_QUOTA_EXCEEDED') {
          throw err;
        }
        lastError = err;
        if (hasMoreCandidates && (err.code === 'MODEL_UNAVAILABLE' || err.code === 'TIMEOUT' || err.code === 'NETWORK_FAILURE')) {
          continue;
        }
        throw err;
      }

      const isAbort = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('abort');
      const wrapped = new AiServiceError(
        isAbort ? 'TIMEOUT' : 'NETWORK_FAILURE',
        err?.message || 'Network failure contacting Gemini',
        isAbort ? 504 : 502
      );
      attempt.error = wrapped.code;
      attempts.push(attempt);
      lastError = wrapped;
      if (hasMoreCandidates) continue;
      throw wrapped;
    }
  }

  throw lastError || new AiServiceError('MODEL_UNAVAILABLE', 'All model candidates failed', 503);
}
