import type { RoutineModel } from '../types/energy.ts';
import type { Task } from '../types/task.ts';
import {
  buildOccupiedIntervalsForDate,
  intervalsOverlap,
  type OccupiedSlotInput,
} from '../engine/circadianEngine.ts';
import { normalizeRoutineHHMM } from './routinePersistence.ts';
import { getLocalTimeParts, timeToDecimalHour, utcIsoToLocalParts } from './timezone.ts';

export interface ReplanCandidateChange {
  taskId?: string;
  title: string;
  originalStartTime?: string;
  newStartTime: string;
  newEndTime?: string;
  suggestedEndTime?: string;
  reason: string;
  category?: string;
  indicator: 'peak' | 'slump' | 'meal' | 'caffeineCutoff' | 'secondWind';
}

export interface ReplanSourceTask {
  id?: string;
  title: string;
  scheduledStartTime?: string;
  durationMinutes?: number;
  category?: string;
}

export interface ReplanValidationParams {
  remainingSchedule: ReplanSourceTask[];
  routine: RoutineModel;
  lockedEvents?: OccupiedSlotInput[];
  timeZone: string;
  currentDate: string;
}

export type ReplanRejectionReason =
  | 'EMPTY_RESPONSE'
  | 'MISSING_TASK'
  | 'DUPLICATE_TASK'
  | 'INVALID_TIME'
  | 'DURATION_EXCEEDED'
  | 'BEFORE_WAKE'
  | 'AFTER_BEDTIME'
  | 'OVERLAPPING_TASKS'
  | 'LOCKED_CONFLICT';

export interface ValidatedReplanResult<T extends ReplanCandidateChange> {
  valid: boolean;
  reason?: ReplanRejectionReason;
  message?: string;
  changes: T[];
}

const STRICT_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function toOffsetFromWake(minuteOfDay: number, wakeMinute: number): number {
  return ((minuteOfDay - wakeMinute) % 1440 + 1440) % 1440;
}

export function resolveRealScheduledFromTime(
  task: ReplanSourceTask,
  timeZone: string
): string {
  if (!task.scheduledStartTime) return 'Unscheduled';
  const parts = utcIsoToLocalParts(task.scheduledStartTime, timeZone);
  return parts ? parts.hhmm : 'Unscheduled';
}

export function validateReplanOutput<T extends ReplanCandidateChange>(
  aiChanges: T[] | null | undefined,
  params: ReplanValidationParams
): ValidatedReplanResult<T> {
  const expected = params.remainingSchedule || [];
  if (!Array.isArray(aiChanges) || (expected.length > 0 && aiChanges.length === 0)) {
    return {
      valid: false,
      reason: 'EMPTY_RESPONSE',
      message: 'AI returned no schedule updates.',
      changes: [],
    };
  }

  const wakeHHMM = normalizeRoutineHHMM(params.routine.wakeTime || params.routine.wake_time, '06:30');
  const sleepHHMM = normalizeRoutineHHMM(params.routine.sleepTime || params.routine.sleep_time, '22:30');
  const wakeH = timeToDecimalHour(wakeHHMM);
  const sleepH = timeToDecimalHour(sleepHHMM);
  const wakeMin = Math.round(wakeH * 60);
  let sleepSpanMin = Math.round(sleepH * 60) - wakeMin;
  if (sleepSpanMin <= 0) sleepSpanMin += 1440;

  const lockedIntervals = buildOccupiedIntervalsForDate(
    params.lockedEvents || [],
    params.currentDate,
    params.timeZone
  );

  const matchedTaskKeys = new Set<string>();
  const placedIntervals: { start: number; end: number }[] = [];
  const normalizedChanges: T[] = [];

  for (const change of aiChanges) {
    const startStr = (change.newStartTime || '').trim();
    if (!STRICT_HHMM_RE.test(startStr)) {
      return {
        valid: false,
        reason: 'INVALID_TIME',
        message: `AI suggested an invalid time (${startStr || 'empty'}).`,
        changes: [],
      };
    }

    const matchedIndex = expected.findIndex((t, idx) => {
      const key = t.id || `idx-${idx}`;
      if (matchedTaskKeys.has(key)) return false;
      if (change.taskId && t.id === change.taskId) return true;
      return t.title.trim().toLowerCase() === (change.title || '').trim().toLowerCase();
    });

    if (matchedIndex === -1 && expected.length > 0) {
      return {
        valid: false,
        reason: 'DUPLICATE_TASK',
        message: 'AI returned duplicate or unrecognized tasks.',
        changes: [],
      };
    }

    const sourceTask = matchedIndex >= 0 ? expected[matchedIndex] : undefined;
    if (sourceTask) {
      matchedTaskKeys.add(sourceTask.id || `idx-${matchedIndex}`);
    }

    const durationMin = Math.max(5, Math.min(480, sourceTask?.durationMinutes || 30));
    const startMin = hhmmToMinutes(startStr);

    const optionalEndStr = (change.newEndTime || change.suggestedEndTime || '').trim();
    if (optionalEndStr) {
      if (!STRICT_HHMM_RE.test(optionalEndStr)) {
        return {
          valid: false,
          reason: 'INVALID_TIME',
          message: `AI suggested an invalid end time (${optionalEndStr}).`,
          changes: [],
        };
      }
      let span = hhmmToMinutes(optionalEndStr) - startMin;
      if (span <= 0) span += 1440;
      if (span > durationMin) {
        return {
          valid: false,
          reason: 'DURATION_EXCEEDED',
          message: 'AI allocated a slot longer than the task duration.',
          changes: [],
        };
      }
    }

    const offsetStart = toOffsetFromWake(startMin, wakeMin);
    const offsetEnd = offsetStart + durationMin;

    if (offsetStart >= sleepSpanMin && offsetStart < 1440) {
      if (startMin < wakeMin && !(sleepMinCrossesMidnight(wakeMin, sleepHHMM) && startMin + 1440 <= wakeMin + sleepSpanMin)) {
        return {
          valid: false,
          reason: 'BEFORE_WAKE',
          message: `AI placed "${change.title}" before your wake time (${wakeHHMM}).`,
          changes: [],
        };
      }
      return {
        valid: false,
        reason: 'AFTER_BEDTIME',
        message: `AI placed "${change.title}" past your bedtime (${sleepHHMM}).`,
        changes: [],
      };
    }

    if (offsetEnd > sleepSpanMin) {
      return {
        valid: false,
        reason: 'AFTER_BEDTIME',
        message: `AI scheduled "${change.title}" past your bedtime (${sleepHHMM}).`,
        changes: [],
      };
    }

    const dayEndMin = startMin + durationMin;
    if (placedIntervals.some((iv) => intervalsOverlap(startMin, dayEndMin, iv.start, iv.end))) {
      return {
        valid: false,
        reason: 'OVERLAPPING_TASKS',
        message: 'AI suggested overlapping tasks.',
        changes: [],
      };
    }

    if (lockedIntervals.some((iv) => intervalsOverlap(startMin, dayEndMin, iv.start, iv.end))) {
      return {
        valid: false,
        reason: 'LOCKED_CONFLICT',
        message: 'AI conflicted with a locked calendar event or class.',
        changes: [],
      };
    }

    placedIntervals.push({ start: startMin, end: dayEndMin });

    const realFrom = sourceTask
      ? resolveRealScheduledFromTime(sourceTask, params.timeZone)
      : change.originalStartTime && STRICT_HHMM_RE.test(change.originalStartTime)
      ? change.originalStartTime
      : 'Unscheduled';

    normalizedChanges.push({
      ...change,
      taskId: sourceTask?.id ?? change.taskId,
      title: sourceTask?.title ?? change.title,
      originalStartTime: realFrom,
    });
  }

  for (let i = 0; i < expected.length; i++) {
    const key = expected[i].id || `idx-${i}`;
    if (!matchedTaskKeys.has(key)) {
      return {
        valid: false,
        reason: 'MISSING_TASK',
        message: `AI missed "${expected[i].title}" in the suggested plan.`,
        changes: [],
      };
    }
  }

  return {
    valid: true,
    changes: normalizedChanges,
  };
}

function sleepMinCrossesMidnight(wakeMin: number, sleepHHMM: string): boolean {
  return hhmmToMinutes(sleepHHMM) <= wakeMin;
}

export interface ScheduleSlipStatus {
  overdueCount: number;
  overdueMinutes: number;
  isBehind: boolean;
  reasonText: string;
}

export function getScheduleSlipStatus(
  tasks: Task[],
  timeZone: string,
  nowDate: Date = new Date()
): ScheduleSlipStatus {
  const nowMs = nowDate.getTime();
  const todayStr = getLocalTimeParts(nowDate, timeZone).dateStr;

  let overdueCount = 0;
  let maxLateMinutes = 0;

  for (const t of tasks || []) {
    if (t.isCompleted) continue;

    let taskPastDue = false;
    if (t.scheduledEndTime || t.scheduledStartTime) {
      const endIso = t.scheduledEndTime || t.scheduledStartTime;
      const endMs = endIso ? Date.parse(endIso) : NaN;
      if (Number.isFinite(endMs) && endMs < nowMs) {
        const endParts = utcIsoToLocalParts(endIso, timeZone);
        if (!endParts || endParts.dateStr <= todayStr) {
          taskPastDue = true;
          const lateMins = Math.max(1, Math.round((nowMs - endMs) / 60_000));
          if (endParts?.dateStr === todayStr && lateMins > maxLateMinutes) {
            maxLateMinutes = lateMins;
          }
        }
      }
    }

    if (!taskPastDue && t.dueDate && t.dueDate < todayStr) {
      taskPastDue = true;
    }

    if (taskPastDue) {
      overdueCount++;
    }
  }

  if (overdueCount === 0) {
    return {
      overdueCount: 0,
      overdueMinutes: 0,
      isBehind: false,
      reasonText: 'Adjust remaining tasks around your energy',
    };
  }

  const roundedLate = maxLateMinutes > 0 ? Math.min(360, Math.max(5, Math.round(maxLateMinutes / 5) * 5)) : 0;
  return {
    overdueCount,
    overdueMinutes: roundedLate,
    isBehind: true,
    reasonText:
      roundedLate > 0
        ? `Schedule running ${roundedLate} min behind`
        : `${overdueCount} overdue task${overdueCount > 1 ? 's' : ''} ready to move`,
  };
}
