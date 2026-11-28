import type { CadenceActivity } from '../theme/colors.ts';
import type { RoutineModel, DailyBiometrics, BoostOption } from '../types/energy.ts';
import {
  AskOutputSchema,
  BestSlotOutputSchema,
  ReplanOutputSchema,
  RequestPayloadSchema,
  type AiErrorCode,
} from '../utils/aiSchemas.ts';
import {
  calculateCircadianPhases,
  computeAdaptiveEnergyWindows,
  findBestSlot,
  computeDeterministicReplan,
} from '../engine/circadianEngine.ts';
import type { AdaptiveEnergyProfile } from '../engine/adaptiveEnergyEngine.ts';
import {
  addMinutesToTime,
  getDeviceTimezone,
  getLocalDateString,
  getLocalTimeParts,
} from '../utils/timezone.ts';
import {
  resolveRealScheduledFromTime,
  validateReplanOutput,
} from '../utils/replanValidation.ts';

export type { AiErrorCode };

let supabaseModule: any = null;
async function getSupabase() {
  if (!supabaseModule) {
    try {
      supabaseModule = await import('../api/supabaseClient.ts');
    } catch {
      return null;
    }
  }
  return supabaseModule;
}

export interface BestSlotParams {
  taskTitle: string;
  category: CadenceActivity;
  durationMinutes: number;
  currentDate?: string;
  nowMinutes?: number;
  timeZone?: string;
  routine: RoutineModel;
  biometrics?: DailyBiometrics | null;
  boosts?: BoostOption[];
  adaptiveProfile?: AdaptiveEnergyProfile | null;
  existingTasks?: {
    title: string;
    startTime?: string;
    endTime?: string;
    durationMinutes?: number;
    isCompleted?: boolean;
    category?: string;
  }[];
}

export interface BestSlotResult {
  suggested_start_time: string; // e.g. "09:10"
  suggested_end_time?: string;
  reason: string;               // e.g. "inside peak"
  source?: 'ai' | 'offline';
  isOffline?: boolean;
}

export interface ReplanParams {
  triggerReason: string;
  overdueMinutes: number;
  currentDate?: string;
  nowMinutes?: number;
  timeZone?: string;
  routine: RoutineModel;
  biometrics?: DailyBiometrics | null;
  boosts?: BoostOption[];
  adaptiveProfile?: AdaptiveEnergyProfile | null;
  remainingSchedule: {
    id?: string;
    title: string;
    category?: CadenceActivity;
    scheduledStartTime?: string;
    scheduledEndTime?: string;
    durationMinutes?: number;
    priority?: string;
    isCompleted?: boolean;
  }[];
  lockedEvents?: {
    id?: string;
    title?: string;
    startTime?: string;
    endTime?: string;
    durationMinutes?: number;
  }[];
}

export interface ReplanSuggestedChange {
  taskId?: string;
  title: string;
  originalStartTime: string;
  newStartTime: string;
  reason: string;
  category?: CadenceActivity;
  indicator: 'peak' | 'slump' | 'meal' | 'caffeineCutoff' | 'secondWind';
}

export interface AiCommandResult {
  actionType: 'CREATE_TASK' | 'RESCHEDULE_TASK' | 'REPLAN' | 'GENERAL_ADVICE';
  message: string;
  source?: 'ai' | 'offline';
  createTaskData?: {
    title: string;
    durationMinutes: number;
    category: CadenceActivity;
    suggestedStartTime: string;
    priority?: 'urgent' | 'high' | 'medium' | 'low';
  };
  rescheduleData?: {
    taskQuery: string;
    shiftMinutes: number;
  };
  replanReason?: string;
}

export interface ReplanResult {
  headline: string;
  overdueText: string;
  suggested_changes: ReplanSuggestedChange[];
  source?: 'ai' | 'offline';
  isOffline?: boolean;
  timedOut?: boolean;
  fallbackNotice?: string;
}

export { addMinutesToTime };

/**
 * Data Minimization: Extracts only derived circadian boundaries.
 * Raw biometric data (HRV ms, resting heart rate, sleep duration) is NEVER sent to AI.
 * A learned rhythm contributes only its derived HH:MM peak/slump ranges — never raw behavior,
 * screen time, pickups, or app names.
 */
export function minimizeRoutineContext(
  routine: RoutineModel,
  adaptiveProfile?: AdaptiveEnergyProfile | null
) {
  const phases = calculateCircadianPhases(routine);
  const learned = computeAdaptiveEnergyWindows(routine, adaptiveProfile);
  return {
    wakeTime: routine.wakeTime || routine.wake_time || '06:30',
    sleepTime: routine.sleepTime || routine.sleep_time || '22:30',
    morningPeak: learned?.peak ?? {
      start: phases.morningPeakFocus.start || '09:00',
      end: phases.morningPeakFocus.end || '11:00',
    },
    slump: learned?.slump ?? {
      start: phases.postprandialDip.start || '13:30',
      end: phases.postprandialDip.end || '15:30',
    },
    secondWind: {
      start: routine.secondWindStart || phases.afternoonPeak.start || '16:00',
      end: routine.secondWindEnd || phases.afternoonPeak.end || '18:00',
    },
    caffeineCutoff: routine.caffeineCutoff || '14:00',
    windDownTime: routine.windDownTime || '21:30',
  };
}

/**
 * Data Minimization: Strips out private notes, IDs, and attendee descriptions from tasks.
 */
export function minimizeTaskSlots(
  tasks?: { title: string; startTime?: string; endTime?: string; category?: string }[]
) {
  if (!tasks || !Array.isArray(tasks)) return [];
  return tasks.slice(0, 30).map((t) => ({
    title: (t.title || 'Task').substring(0, 100),
    startTime: t.startTime,
    endTime: t.endTime,
    category: t.category,
  }));
}

export interface EdgeInvokeResult<T> {
  data: T | null;
  errorCode?: AiErrorCode | 'INVALID_REQUEST';
  notice?: string;
}

function classifyEdgeFailure(error: any, payloadData: any): {
  code: AiErrorCode | 'INVALID_REQUEST';
  retryable: boolean;
  notice: string;
  isOffline: boolean;
} {
  const status = Number(error?.context?.status || error?.status || payloadData?.status || 0);
  const bodyCode = String(payloadData?.code || '');
  const msg = String(payloadData?.error || error?.message || '').toLowerCase();

  if (status === 429 || bodyCode === 'RATE_LIMIT_EXCEEDED' || bodyCode === 'API_QUOTA_EXCEEDED' || msg.includes('daily ai') || msg.includes('quota')) {
    return {
      code: bodyCode === 'API_QUOTA_EXCEEDED' ? 'API_QUOTA_EXCEEDED' : 'RATE_LIMIT_EXCEEDED',
      retryable: false,
      isOffline: false,
      notice: 'Daily Cadence AI quota reached · Using suggested time',
    };
  }
  if (status === 401 || bodyCode === 'UNAUTHORIZED') {
    return { code: 'UNAUTHORIZED', retryable: false, isOffline: false, notice: 'Using suggested time' };
  }
  if (status === 400 || bodyCode === 'INVALID_REQUEST') {
    return { code: 'INVALID_REQUEST', retryable: false, isOffline: false, notice: 'Using suggested time' };
  }
  if (msg.includes('timeout') || status === 504) {
    return { code: 'TIMEOUT', retryable: false, isOffline: false, notice: 'AI request timed out · Using suggested time' };
  }
  if (bodyCode === 'INVALID_RESPONSE') {
    return { code: 'INVALID_RESPONSE', retryable: false, isOffline: false, notice: 'Using suggested time' };
  }
  if (bodyCode === 'MODEL_UNAVAILABLE' || status === 503) {
    return { code: 'MODEL_UNAVAILABLE', retryable: true, isOffline: false, notice: 'Cadence AI busy · Using suggested time' };
  }
  return { code: 'NETWORK_FAILURE', retryable: true, isOffline: true, notice: 'Offline — using local schedule' };
}

let aiQuotaCooldownUntil = 0;

/**
 * Invokes the secure Supabase Edge Function 'ai-schedule' with timeout and single backoff retry.
 * Validates outbound payload and distinguishes 401/429/timeout (non-retryable) from transient network errors.
 */
export async function invokeAiScheduleEdgeFunctionDetailed<T>(
  payload: Record<string, any>,
  maxRetries = 1,
  timeoutMs = 20000,
  injectedClient?: any
): Promise<EdgeInvokeResult<T> & { isOffline?: boolean }> {
  const requestCheck = RequestPayloadSchema.safeParse(payload);
  if (!requestCheck.success) {
    return { data: null, errorCode: 'INVALID_REQUEST', notice: 'Using suggested time', isOffline: false };
  }

  if (!injectedClient && Date.now() < aiQuotaCooldownUntil) {
    return {
      data: null,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      notice: 'Daily Cadence AI quota reached · Using suggested time',
      isOffline: false,
    };
  }

  const mod = injectedClient
    ? { supabase: injectedClient, isSupabaseConfigured: () => true }
    : await getSupabase();
  if (!mod || !mod.isSupabaseConfigured || !mod.isSupabaseConfigured()) {
    return { data: null, errorCode: 'UNAUTHORIZED', notice: 'Using suggested time', isOffline: false };
  }
  const { supabase } = mod;

  // Ensure active non-guest session exists (guests bypass directly to deterministic engine)
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (
      !session?.access_token ||
      session.user?.id === 'guest-user-12345' ||
      (session.user as any)?.is_anonymous
    ) {
      return { data: null, errorCode: 'UNAUTHORIZED', notice: 'Using suggested time', isOffline: false };
    }
  } catch {
    return { data: null, errorCode: 'UNAUTHORIZED', notice: 'Using suggested time', isOffline: false };
  }

  let lastCode: AiErrorCode | 'INVALID_REQUEST' = 'NETWORK_FAILURE';
  let lastNotice = 'Using suggested time';
  let lastOffline = false;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let timer: any;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('AI_FUNCTION_TIMEOUT')), timeoutMs);
      });

      const invokePromise = supabase.functions.invoke('ai-schedule', {
        body: requestCheck.data,
      });

      const res = await Promise.race([invokePromise, timeoutPromise]);

      if (res.error || res.data?.success === false) {
        const failure = classifyEdgeFailure(res.error, res.data);
        lastCode = failure.code;
        lastNotice = failure.notice;
        lastOffline = failure.isOffline;
        if (!injectedClient && (failure.code === 'RATE_LIMIT_EXCEEDED' || failure.code === 'API_QUOTA_EXCEEDED')) {
          aiQuotaCooldownUntil = Date.now() + 60_000;
        }
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.info(`[aiScheduler] Fallback (${failure.code}, attempt ${attempt + 1})`);
        }
        if (failure.retryable && attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
          continue;
        }
        return { data: null, errorCode: lastCode, notice: lastNotice, isOffline: lastOffline };
      }

      const responseData = res.data;
      if (responseData?.success && responseData?.data) {
        return { data: responseData.data as T, isOffline: false };
      }

      return { data: null, errorCode: 'INVALID_RESPONSE', notice: 'Using suggested time', isOffline: false };
    } catch (err: any) {
      const failure = classifyEdgeFailure(err, null);
      lastCode = failure.code;
      lastNotice = failure.notice;
      lastOffline = failure.isOffline;
      if (!injectedClient && (failure.code === 'RATE_LIMIT_EXCEEDED' || failure.code === 'API_QUOTA_EXCEEDED')) {
        aiQuotaCooldownUntil = Date.now() + 60_000;
      }
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.info(`[aiScheduler] Fallback (${failure.code}, attempt ${attempt + 1})`);
      }
      if (failure.retryable && attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
        continue;
      }
      return { data: null, errorCode: lastCode, notice: lastNotice, isOffline: lastOffline };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return { data: null, errorCode: lastCode, notice: lastNotice, isOffline: lastOffline };
}

export async function invokeAiScheduleEdgeFunction<T>(
  payload: Record<string, any>,
  maxRetries = 1,
  timeoutMs = 20000,
  injectedClient?: any
): Promise<T | null> {
  const res = await invokeAiScheduleEdgeFunctionDetailed<T>(payload, maxRetries, timeoutMs, injectedClient);
  return res.data;
}

export type AiNoticeListener = (message: string) => void;
let aiNoticeListeners: AiNoticeListener[] = [];

export function subscribeAiNotice(listener: AiNoticeListener): () => void {
  aiNoticeListeners.push(listener);
  return () => {
    aiNoticeListeners = aiNoticeListeners.filter((l) => l !== listener);
  };
}

export function emitAiNotice(message: string): void {
  for (const listener of aiNoticeListeners) {
    try {
      listener(message);
    } catch { }
  }
}

/**
 * Deterministic Local Best Slot engine backed by unified circadianEngine.
 */
export function computeLocalBestSlot(
  params: BestSlotParams,
  noticeMessage = 'Using suggested time'
): BestSlotResult {
  const timeZone = params.timeZone || getDeviceTimezone();
  const currentDate = params.currentDate || getLocalDateString(new Date(), timeZone);
  const nowMinutes = params.nowMinutes ?? 0;

  emitAiNotice(noticeMessage);

  const suggestion = findBestSlot({
    taskTitle: params.taskTitle,
    category: params.category,
    durationMinutes: params.durationMinutes,
    currentDate,
    nowMinutes,
    routine: params.routine,
    existingSlots: params.existingTasks,
    biometrics: params.biometrics,
    boosts: params.boosts,
    timeZone,
    adaptiveProfile: params.adaptiveProfile,
  });

  return {
    suggested_start_time: suggestion.suggested_start_time,
    suggested_end_time: suggestion.suggested_end_time,
    reason: suggestion.reason,
    source: 'offline',
  };
}

/**
 * Deterministic Local Replanner backed by unified circadianEngine (replans real remaining tasks).
 */
export function computeLocalReplan(
  params: ReplanParams,
  noticeMessage = 'Using suggested time'
): ReplanResult {
  const timeZone = params.timeZone || getDeviceTimezone();
  const now = new Date();
  const localParts = getLocalTimeParts(now, timeZone);
  const currentDate = params.currentDate || localParts.dateStr;
  const nowMinutes = params.nowMinutes ?? localParts.minutesFromMidnight;

  emitAiNotice(noticeMessage);

  const res = computeDeterministicReplan({
    triggerReason: params.triggerReason,
    overdueMinutes: params.overdueMinutes,
    currentDate,
    nowMinutes,
    routine: params.routine,
    remainingSchedule: params.remainingSchedule,
    lockedEvents: params.lockedEvents,
    biometrics: params.biometrics,
    boosts: params.boosts,
    timeZone,
    adaptiveProfile: params.adaptiveProfile,
  });

  return {
    ...res,
    source: 'offline',
  };
}

/** Exact best_slot body sent to ai-schedule (derived, minimized fields only). */
export function buildBestSlotRequestPayload(params: BestSlotParams, currentDate: string) {
  return {
    action: 'best_slot',
    taskTitle: (params.taskTitle || 'Focus Task').trim().slice(0, 120) || 'Focus Task',
    category: params.category,
    durationMinutes: Math.max(5, Math.min(480, Math.round(params.durationMinutes || 30))),
    currentDate,
    derivedRoutine: minimizeRoutineContext(params.routine, params.adaptiveProfile),
    existingSlots: minimizeTaskSlots(params.existingTasks),
  };
}

/** Exact replan body sent to ai-schedule (derived, minimized fields only). */
export function buildReplanRequestPayload(params: ReplanParams, currentDate: string) {
  return {
    action: 'replan',
    triggerReason: (params.triggerReason || 'Schedule update').trim().slice(0, 200) || 'Schedule update',
    overdueMinutes: Math.max(1, Math.min(360, Math.round(params.overdueMinutes || 30))),
    currentDate,
    derivedRoutine: minimizeRoutineContext(params.routine, params.adaptiveProfile),
    remainingSchedule: (params.remainingSchedule || []).slice(0, 30).map((t) => ({
      id: t.id,
      title: (t.title || 'Task').substring(0, 120),
      category: t.category,
      scheduledStartTime: t.scheduledStartTime,
      scheduledEndTime: t.scheduledEndTime,
      durationMinutes: t.durationMinutes,
      priority: t.priority,
    })),
  };
}

let actionRequestSeq = {
  best_slot: 0,
  replan: 0,
  ask: 0,
};

export const aiScheduler = {
  /**
   * Computes deterministic best slot immediately (0 latency, zero API quota usage).
   */
  getDeterministicBestSlot(params: BestSlotParams): BestSlotResult {
    return computeLocalBestSlot(params);
  },

  /**
   * Best Slot Generator via Secure Supabase Edge Function with Zod output verification and deterministic fallback.
   */
  async getBestSlot(params: BestSlotParams): Promise<BestSlotResult> {
    const seq = ++actionRequestSeq.best_slot;
    const timeZone = params.timeZone || getDeviceTimezone();
    const currentDate = params.currentDate || getLocalDateString(new Date(), timeZone);
    const payload = buildBestSlotRequestPayload(params, currentDate);

    const edgeRes = await invokeAiScheduleEdgeFunctionDetailed<BestSlotResult>(payload);
    if (seq !== actionRequestSeq.best_slot) {
      return computeLocalBestSlot({ ...params, currentDate, timeZone });
    }
    if (edgeRes.data) {
      const checked = BestSlotOutputSchema.safeParse(edgeRes.data);
      if (checked.success) {
        return { ...checked.data, source: 'ai' };
      }
    }

    return computeLocalBestSlot({ ...params, currentDate, timeZone }, edgeRes.notice);
  },

  /**
   * Replan Generator via Secure Supabase Edge Function with Zod output verification and deterministic conflict-free fallback.
   */
  async getReplan(params: ReplanParams): Promise<ReplanResult> {
    const seq = ++actionRequestSeq.replan;
    const timeZone = params.timeZone || getDeviceTimezone();
    const currentDate = params.currentDate || getLocalDateString(new Date(), timeZone);
    const payload = buildReplanRequestPayload(params, currentDate);

    const edgeRes = await invokeAiScheduleEdgeFunctionDetailed<ReplanResult>(payload, 1, 20000);
    if (seq !== actionRequestSeq.replan) {
      return computeLocalReplan({ ...params, currentDate, timeZone });
    }
    if (edgeRes.data) {
      const checked = ReplanOutputSchema.safeParse(edgeRes.data);
      if (checked.success) {
        const validation = validateReplanOutput(checked.data.suggested_changes, {
          remainingSchedule: params.remainingSchedule,
          routine: params.routine,
          lockedEvents: params.lockedEvents,
          timeZone,
          currentDate,
        });

        if (validation.valid && validation.changes.length > 0) {
          return {
            ...(checked.data as ReplanResult),
            suggested_changes: validation.changes.map((c) => ({
              ...c,
              category: c.category as CadenceActivity | undefined,
            })),
            source: 'ai',
            isOffline: false,
            timedOut: false,
          };
        }

        if (!validation.valid && params.remainingSchedule.length > 0) {
          const fallback = computeLocalReplan({ ...params, currentDate, timeZone });
          return {
            ...fallback,
            suggested_changes: fallback.suggested_changes.map((c) => {
              const src = params.remainingSchedule.find(
                (t) => (c.taskId && t.id === c.taskId) || t.title.toLowerCase() === c.title.toLowerCase()
              );
              return src ? { ...c, originalStartTime: resolveRealScheduledFromTime(src, timeZone) } : c;
            }),
            isOffline: false,
            timedOut: false,
            fallbackNotice: `${validation.message || 'AI suggestion had invalid times.'} Showing local schedule instead.`,
          };
        }
      }
    }

    const fallback = computeLocalReplan({ ...params, currentDate, timeZone }, edgeRes.notice);
    const timedOut = edgeRes.errorCode === 'TIMEOUT';
    return {
      ...fallback,
      isOffline: Boolean(edgeRes.isOffline),
      timedOut,
      fallbackNotice: timedOut
        ? 'AI took longer than 20 seconds. Showing local schedule — tap Retry to try AI again.'
        : edgeRes.isOffline
          ? 'No internet connection. Showing local schedule.'
          : edgeRes.errorCode === 'RATE_LIMIT_EXCEEDED' || edgeRes.errorCode === 'API_QUOTA_EXCEEDED'
            ? 'AI limit reached. Showing local schedule.'
            : undefined,
    };
  },

  /**
   * Natural Language Command Assistant via Secure Supabase Edge Function with Zod output verification.
   */
  async executeNaturalLanguageCommand(
    userPrompt: string,
    context: {
      routine: RoutineModel;
      tasks: any[];
      readinessScore?: number | null;
      adaptiveProfile?: AdaptiveEnergyProfile | null;
    }
  ): Promise<AiCommandResult> {
    const seq = ++actionRequestSeq.ask;
    const timeZone = getDeviceTimezone();
    const localParts = getLocalTimeParts(new Date(), timeZone);
    const minimizedRoutine = minimizeRoutineContext(context.routine, context.adaptiveProfile);
    const trimmedPrompt = (userPrompt || '').trim().slice(0, 500);
    const sanitizedTasks = (context.tasks || []).slice(0, 30).map((t) => ({
      id: t.id,
      title: (t.title || 'Task').substring(0, 120),
      time: t.scheduledStartTime,
      category: t.taskCategory,
    }));

    const payload = {
      action: 'ask',
      prompt: trimmedPrompt,
      userPrompt: trimmedPrompt,
      derivedRoutine: minimizedRoutine,
      existingTasks: sanitizedTasks,
    };

    const edgeRes = await invokeAiScheduleEdgeFunctionDetailed<AiCommandResult>(payload);
    if (seq === actionRequestSeq.ask && edgeRes.data) {
      const checked = AskOutputSchema.safeParse(edgeRes.data);
      if (checked.success) {
        return {
          ...(checked.data as AiCommandResult),
          source: 'ai',
        };
      }
    }

    emitAiNotice(edgeRes.notice || 'Using offline schedule');

    const phases = calculateCircadianPhases(context.routine);
    const lower = userPrompt.toLowerCase();

    if (lower.includes('caffeine')) {
      const cutoff = context.routine.caffeineCutoff || '14:00';
      return {
        source: 'offline',
        actionType: 'GENERAL_ADVICE',
        message: `Your daily caffeine cutoff is ${cutoff} to protect tonight's deep sleep (${phases.melatoninOnset.start} wind-down).`,
      };
    }

    if (lower.includes('replan') || lower.includes('overrun') || lower.includes('behind')) {
      return {
        source: 'offline',
        actionType: 'REPLAN',
        message: 'Ready to rebalance your remaining schedule around your energy curve.',
        replanReason: userPrompt,
      };
    }

    if (lower.includes('push') || lower.includes('shift') || lower.includes('delay')) {
      const shiftMatch = lower.match(/(\d+)\s*min/);
      const shiftMins = shiftMatch ? Math.min(180, Math.max(15, parseInt(shiftMatch[1], 10))) : 30;
      return {
        source: 'offline',
        actionType: 'RESCHEDULE_TASK',
        message: `Proposed shifting matching tasks by ${shiftMins} minutes. Confirm below to apply.`,
        rescheduleData: {
          taskQuery: lower.includes('admin') ? 'admin' : lower.includes('afternoon') ? 'afternoon' : 'inbox',
          shiftMinutes: shiftMins,
        },
      };
    }

    if (
      lower.includes('schedule') ||
      lower.includes('deep work') ||
      lower.includes('block') ||
      lower.includes('task') ||
      lower.includes('add')
    ) {
      const durMatch = lower.match(/(\d+)\s*m(?:in)?/);
      const dur = durMatch ? Math.min(240, Math.max(15, parseInt(durMatch[1], 10))) : 45;
      const slot = findBestSlot({
        taskTitle: 'Focus Block',
        category: lower.includes('admin') ? 'administration' : 'deep_work',
        durationMinutes: dur,
        currentDate: localParts.dateStr,
        nowMinutes: localParts.minutesFromMidnight,
        routine: context.routine,
        existingSlots: context.tasks,
        timeZone,
        adaptiveProfile: context.adaptiveProfile,
      });

      const titleGuess = lower.includes('product spec')
        ? 'Write product spec'
        : lower.includes('admin')
          ? 'Admin batch'
          : 'Deep work block';

      return {
        source: 'offline',
        actionType: 'CREATE_TASK',
        message: `Suggested ${dur}m "${titleGuess}" at ${slot.suggested_start_time} (${slot.reason}). Review and confirm below.`,
        createTaskData: {
          title: titleGuess,
          durationMinutes: dur,
          category: lower.includes('admin') ? 'administration' : 'deep_work',
          suggestedStartTime: slot.suggested_start_time,
          priority: 'high',
        },
      };
    }

    const readinessText =
      typeof context.readinessScore === 'number'
        ? `Your measured readiness is ${context.readinessScore}%. `
        : '';
    return {
      source: 'offline',
      actionType: 'GENERAL_ADVICE',
      message: `${readinessText}Best focus time runs ${phases.morningPeakFocus.start}–${phases.morningPeakFocus.end}, low-energy time at ${phases.postprandialDip.start}, and second boost at ${phases.afternoonPeak.start}.`,
    };
  },

  async ask(
    prompt: string,
    context: {
      routine: RoutineModel;
      tasks: any[];
      readinessScore?: number | null;
    }
  ): Promise<AiCommandResult> {
    return this.executeNaturalLanguageCommand(prompt, context);
  },
};
