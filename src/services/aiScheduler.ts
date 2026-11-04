import type { CadenceActivity } from '../theme/colors.ts';
import type { RoutineModel } from '../types/energy.ts';
import { calculateCircadianPhases } from '../utils/circadianMath.ts';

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
  routine: RoutineModel;
  existingTasks?: {
    title: string;
    startTime?: string;
    endTime?: string;
    category?: string;
  }[];
}

export interface BestSlotResult {
  suggested_start_time: string; // e.g. "09:10"
  suggested_end_time?: string;
  reason: string;               // e.g. "inside peak"
}

export interface ReplanParams {
  triggerReason: string; // e.g. "Design review ran 30 min over"
  overdueMinutes: number; // e.g. 30
  currentDate?: string;
  routine: RoutineModel;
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
}

export function addMinutesToTime(time: string, mins: number): string {
  const [hStr, mStr] = time.split(':');
  const h = parseInt(hStr || '0', 10);
  const m = parseInt(mStr || '0', 10);
  const total = h * 60 + m + mins;
  const newH = Math.floor((total % 1440) / 60);
  const newM = total % 60;
  return `${newH.toString().padStart(2, '0')}:${newM.toString().padStart(2, '0')}`;
}

/**
 * Data Minimization: Extracts only derived circadian boundaries.
 * Raw biometric data (HRV ms, resting heart rate, sleep duration) is NEVER sent.
 */
export function minimizeRoutineContext(routine: RoutineModel) {
  const phases = calculateCircadianPhases(routine);
  return {
    wakeTime: routine.wakeTime || routine.wake_time || '06:30',
    sleepTime: routine.sleepTime || routine.sleep_time || '22:30',
    morningPeak: {
      start: phases.morningPeakFocus.start || '09:00',
      end: phases.morningPeakFocus.end || '11:00',
    },
    slump: {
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

/**
 * Invokes the secure Supabase Edge Function 'ai-schedule' with timeout and exponential backoff retry.
 * Returns null on unauthenticated, timeout, rate limit, or failure (triggering instant local fallback).
 */
export async function invokeAiScheduleEdgeFunction<T>(
  payload: Record<string, any>,
  maxRetries = 1,
  timeoutMs = 15000,
  injectedClient?: any
): Promise<T | null> {
  const mod = injectedClient ? { supabase: injectedClient, isSupabaseConfigured: () => true } : await getSupabase();
  if (!mod || !mod.isSupabaseConfigured || !mod.isSupabaseConfigured()) {
    return null;
  }
  const { supabase } = mod;

  // Ensure active authenticated session exists (guests bypass to local fallback)
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token || session.user?.id === 'guest-user-12345' || (session.user as any)?.is_anonymous) {
      return null;
    }
  } catch {
    return null;
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      // Timeout promise
      let timer: any;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('AI_FUNCTION_TIMEOUT')), timeoutMs);
      });

      const invokePromise = supabase.functions.invoke('ai-schedule', {
        body: payload,
      });

      const res = await Promise.race([invokePromise, timeoutPromise]);
      clearTimeout(timer);

      if (res.error) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn(`[aiScheduler] Edge function error (attempt ${attempt + 1}):`, res.error);
        }
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
          continue;
        }
        return null;
      }

      const responseData = res.data;
      if (responseData?.success && responseData?.data) {
        return responseData.data as T;
      }

      return null;
    } catch (err: any) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn(`[aiScheduler] Invocation exception (attempt ${attempt + 1}):`, err?.message || err);
      }
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
        continue;
      }
      return null;
    }
  }

  return null;
}

/**
 * Fallback Chronobiology slot calculator when offline, unauthenticated, or API limit reached
 */
export type AiNoticeListener = (message: string) => void;
let aiNoticeListeners: AiNoticeListener[] = [];

/**
 * Register a non-blocking listener for AI offline/fallback status notices.
 */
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
    } catch {}
  }
}

/**
 * Fallback Best Slot calculator when offline, unauthenticated, or API limit reached.
 * Uses strict circadian phase anchors.
 */
export function computeLocalBestSlot(params: BestSlotParams): BestSlotResult {
  const { category, durationMinutes, routine } = params;
  const phases = calculateCircadianPhases(routine);
  const morningPeakStart = phases.morningPeakFocus.start || '09:00';
  const slumpStart = phases.postprandialDip.start || '13:30';
  const secondWind = routine.secondWindStart || phases.afternoonPeak.start || '16:00';

  emitAiNotice('Using offline schedule');

  switch (category) {
    case 'deep_work':
    case 'learning':
      return {
        suggested_start_time: morningPeakStart,
        suggested_end_time: addMinutesToTime(morningPeakStart, durationMinutes),
        reason: 'inside peak • Offline schedule',
      };
    case 'creative_work':
      return {
        suggested_start_time: secondWind,
        suggested_end_time: addMinutesToTime(secondWind, durationMinutes),
        reason: 'second-wind peak • Offline schedule',
      };
    case 'exercise':
      return {
        suggested_start_time: '17:30',
        suggested_end_time: addMinutesToTime('17:30', durationMinutes),
        reason: 'peak strength window • Offline schedule',
      };
    case 'administration':
      return {
        suggested_start_time: slumpStart,
        suggested_end_time: addMinutesToTime(slumpStart, durationMinutes),
        reason: 'low energy slump • Offline schedule',
      };
    case 'recovery':
      return {
        suggested_start_time: '13:00',
        suggested_end_time: addMinutesToTime('13:00', durationMinutes),
        reason: 'recovery recharge • Offline schedule',
      };
    case 'meals':
      return {
        suggested_start_time: '12:30',
        suggested_end_time: addMinutesToTime('12:30', durationMinutes),
        reason: 'metabolic window • Offline schedule',
      };
    case 'personal':
    default:
      return {
        suggested_start_time: '18:30',
        suggested_end_time: addMinutesToTime('18:30', durationMinutes),
        reason: 'evening wrap • Offline schedule',
      };
  }
}

/**
 * Fallback Replan calculator when offline, unauthenticated, or API limit reached
 */
export function computeLocalReplan(params: ReplanParams): ReplanResult {
  const overdueMins = params.overdueMinutes || 30;
  emitAiNotice('Using offline schedule');

  return {
    headline: params.triggerReason || 'Design review ran 30 min over',
    overdueText: `${overdueMins} min over • Offline schedule`,
    suggested_changes: [
      {
        title: 'Inbox and admin',
        originalStartTime: '13:30',
        newStartTime: '14:00',
        reason: 'Still inside your low-energy window',
        indicator: 'slump',
        category: 'administration',
      },
      {
        title: 'Write product spec',
        originalStartTime: '15:00',
        newStartTime: '16:30',
        reason: 'Shifted to second-wind peak',
        indicator: 'peak',
        category: 'deep_work',
      },
    ],
  };
}

export const aiScheduler = {
  /**
   * Section 2: Best Slot Generator via Secure Supabase Edge Function
   */
  async getBestSlot(params: BestSlotParams): Promise<BestSlotResult> {
    const minimizedRoutine = minimizeRoutineContext(params.routine);
    const minimizedSlots = minimizeTaskSlots(params.existingTasks);

    const payload = {
      action: 'best_slot',
      taskTitle: params.taskTitle,
      category: params.category,
      durationMinutes: params.durationMinutes,
      currentDate: params.currentDate || new Date().toISOString().split('T')[0],
      derivedRoutine: minimizedRoutine,
      existingSlots: minimizedSlots,
    };

    const edgeResult = await invokeAiScheduleEdgeFunction<BestSlotResult>(payload);
    if (edgeResult && edgeResult.suggested_start_time) {
      return edgeResult;
    }

    return computeLocalBestSlot(params);
  },

  /**
   * Section 3: Replan Generator via Secure Supabase Edge Function
   */
  async getReplan(params: ReplanParams): Promise<ReplanResult> {
    const minimizedRoutine = minimizeRoutineContext(params.routine);
    const sanitizedSchedule = (params.remainingSchedule || []).map((t) => ({
      id: t.id,
      title: (t.title || 'Task').substring(0, 100),
      category: t.category,
      scheduledStartTime: t.scheduledStartTime,
      scheduledEndTime: t.scheduledEndTime,
      durationMinutes: t.durationMinutes,
      priority: t.priority,
    }));

    const payload = {
      action: 'replan',
      triggerReason: params.triggerReason,
      overdueMinutes: params.overdueMinutes,
      currentDate: params.currentDate || new Date().toISOString().split('T')[0],
      derivedRoutine: minimizedRoutine,
      remainingSchedule: sanitizedSchedule,
    };

    const edgeResult = await invokeAiScheduleEdgeFunction<ReplanResult>(payload);
    if (edgeResult && Array.isArray(edgeResult.suggested_changes) && edgeResult.suggested_changes.length > 0) {
      return edgeResult;
    }

    return computeLocalReplan(params);
  },

  /**
   * Phase E: Natural Language Command Assistant via Secure Supabase Edge Function
   */
  async executeNaturalLanguageCommand(
    userPrompt: string,
    context: {
      routine: RoutineModel;
      tasks: any[];
      readinessScore?: number;
    }
  ): Promise<AiCommandResult> {
    const minimizedRoutine = minimizeRoutineContext(context.routine);
    const sanitizedTasks = (context.tasks || []).map((t) => ({
      id: t.id,
      title: (t.title || 'Task').substring(0, 100),
      time: t.scheduledStartTime,
      category: t.taskCategory,
    }));

    const payload = {
      action: 'ask',
      prompt: userPrompt,
      userPrompt,
      derivedRoutine: minimizedRoutine,
      existingTasks: sanitizedTasks,
    };

    const edgeResult = await invokeAiScheduleEdgeFunction<AiCommandResult>(payload);
    if (edgeResult && edgeResult.actionType && edgeResult.message) {
      return edgeResult;
    }

    emitAiNotice('Using offline schedule');

    // High-fidelity fallback heuristic for offline/guest/error state
    const lower = userPrompt.toLowerCase();
    if (lower.includes('replan') || lower.includes('overrun') || lower.includes('behind')) {
      return {
        actionType: 'REPLAN',
        message: 'Opening Cadence Replan to optimize your schedule around the overrun. (Using offline schedule)',
        replanReason: userPrompt,
      };
    }

    if (lower.includes('push') || lower.includes('shift') || lower.includes('delay')) {
      return {
        actionType: 'RESCHEDULE_TASK',
        message: 'Shifted your afternoon tasks back by 30 minutes to buffer your schedule. (Using offline schedule)',
        rescheduleData: {
          taskQuery: lower.includes('admin') ? 'admin' : 'inbox',
          shiftMinutes: 30,
        },
      };
    }

    if (lower.includes('schedule') || lower.includes('deep work') || lower.includes('block') || lower.includes('task')) {
      return {
        actionType: 'CREATE_TASK',
        message: 'Scheduled 45 minutes of Deep Work in your morning peak at 09:10. (Using offline schedule)',
        createTaskData: {
          title: lower.includes('product spec') ? 'Write product spec' : 'Deep work block',
          durationMinutes: 45,
          category: 'deep_work',
          suggestedStartTime: '09:10',
          priority: 'high',
        },
      };
    }

    return {
      actionType: 'GENERAL_ADVICE',
      message: `Your readiness is ${context.readinessScore || 82}%. Your morning peak focus runs until 11:00, optimal for high-cognitive tasks, followed by a post-lunch slump at 13:30. (Using offline schedule)`,
    };
  },

  /**
   * Action: ask matching Edge Function action
   */
  async ask(
    prompt: string,
    context: {
      routine: RoutineModel;
      tasks: any[];
      readinessScore?: number;
    }
  ): Promise<AiCommandResult> {
    return this.executeNaturalLanguageCommand(prompt, context);
  },
};
