import type { Task } from '../types/task.ts';
import type { RoutineModel } from '../types/energy.ts';
import { calculateCircadianPhases } from '../engine/circadianEngine.ts';
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_COPY,
} from '../constants/notificationCopy.ts';
import {
  addMinutesToTime,
  getDeviceTimezone,
  getLocalDateString,
  getLocalTimeParts,
  shiftDateString,
  zonedDateTimeToUtcIso,
} from './timezone.ts';

export interface NotificationSettings {
  enabled: boolean;
  taskStartEnabled: boolean;
  taskLeadMinutes: number;
  energyPeakEnabled: boolean;
  dailyPlanEnabled: boolean;
  overdueEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string; // HH:MM
  quietEnd: string;   // HH:MM
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  taskStartEnabled: true,
  taskLeadMinutes: 10,
  energyPeakEnabled: true,
  dailyPlanEnabled: true,
  overdueEnabled: true,
  quietHoursEnabled: true,
  quietStart: '22:00',
  quietEnd: '07:00',
};

export type PlannedNotificationType =
  | 'task-start'
  | 'energy-peak'
  | 'daily-plan'
  | 'overdue';

export interface PlannedNotification {
  key: string;
  type: PlannedNotificationType;
  channelId: string;
  fireAtMs: number;
  fireAtIso: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

const MAX_PLANNED_NOTIFICATIONS = 40;

function parseHHMMToMinutes(hhmm: string): number | null {
  const m = (hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Checks if local wall-clock time falls within quiet hours [quietStart, quietEnd).
 * Supports overnight ranges that wrap past midnight (e.g. 22:00 -> 07:00).
 */
export function isTimeInQuietHours(
  hhmm: string,
  quietStart: string,
  quietEnd: string
): boolean {
  const current = parseHHMMToMinutes(hhmm);
  const start = parseHHMMToMinutes(quietStart);
  const end = parseHHMMToMinutes(quietEnd);
  if (current === null || start === null || end === null) return false;
  if (start === end) return false;

  if (start < end) {
    return current >= start && current < end;
  }
  // Wraps across midnight: e.g. 22:00..23:59 or 00:00..06:59
  return current >= start || current < end;
}

function shouldSuppressForQuietHours(
  fireAt: Date,
  timeZone: string,
  settings: NotificationSettings
): boolean {
  if (!settings.quietHoursEnabled) return false;
  const local = getLocalTimeParts(fireAt, timeZone);
  return isTimeInQuietHours(local.hhmm, settings.quietStart, settings.quietEnd);
}

export function computeNotificationPlan(params: {
  tasks: Task[];
  routine: RoutineModel;
  settings: NotificationSettings;
  now?: Date;
  timeZone?: string;
  horizonHours?: number;
}): PlannedNotification[] {
  const {
    tasks,
    routine,
    settings,
    now = new Date(),
    timeZone = getDeviceTimezone(),
    horizonHours = 36,
  } = params;

  if (!settings.enabled) return [];

  const nowMs = now.getTime();
  const minFireMs = nowMs + 10_000;
  const maxFireMs = nowMs + Math.max(1, horizonHours) * 3_600_000;
  const items: PlannedNotification[] = [];

  const pushIfEligible = (candidate: Omit<PlannedNotification, 'fireAtIso'>) => {
    if (candidate.fireAtMs <= minFireMs || candidate.fireAtMs > maxFireMs) return;
    const fireDate = new Date(candidate.fireAtMs);
    if (shouldSuppressForQuietHours(fireDate, timeZone, settings)) return;
    items.push({
      ...candidate,
      fireAtIso: fireDate.toISOString(),
    });
  };

  const incompleteTasks = (tasks || []).filter((t) => !t.isCompleted);

  // 1. Task start reminders (respecting lead time)
  if (settings.taskStartEnabled) {
    const leadMs = Math.max(0, Math.min(120, settings.taskLeadMinutes)) * 60_000;
    for (const task of incompleteTasks) {
      const startIso = task.scheduledStartTime || task.scheduled_start;
      if (!startIso) continue;
      const startMs = new Date(startIso).getTime();
      if (Number.isNaN(startMs)) continue;

      const fireAtMs = startMs - leadMs;
      const copy = NOTIFICATION_COPY.taskStart(task.title, settings.taskLeadMinutes);
      pushIfEligible({
        key: `task-start:${task.id}`,
        type: 'task-start',
        channelId: NOTIFICATION_CHANNELS.taskStart.id,
        fireAtMs,
        title: copy.title,
        body: copy.body,
        data: {
          type: 'task-start',
          taskId: task.id,
          screen: 'Today',
        },
      });
    }
  }

  // 2. Energy peak window & Daily Planning across today + next 2 days
  const baseDate = getLocalDateString(now, timeZone);
  const phases = calculateCircadianPhases(routine);
  const dailyPlanHHMM = addMinutesToTime(routine.wakeTime || '07:00', 15);

  for (let offset = 0; offset < 3; offset++) {
    const dayStr = shiftDateString(baseDate, offset);

    if (settings.energyPeakEnabled) {
      const peakStartIso = zonedDateTimeToUtcIso(dayStr, phases.morningPeakFocus.start, timeZone);
      const peakStartMs = new Date(peakStartIso).getTime();
      const copy = NOTIFICATION_COPY.energyPeak(
        phases.morningPeakFocus.start,
        phases.morningPeakFocus.end
      );
      pushIfEligible({
        key: `energy-peak:${dayStr}`,
        type: 'energy-peak',
        channelId: NOTIFICATION_CHANNELS.energyPeak.id,
        fireAtMs: peakStartMs,
        title: copy.title,
        body: copy.body,
        data: {
          type: 'energy-peak',
          date: dayStr,
          screen: 'Energy',
        },
      });
    }

    if (settings.dailyPlanEnabled) {
      const planIso = zonedDateTimeToUtcIso(dayStr, dailyPlanHHMM, timeZone);
      const planMs = new Date(planIso).getTime();
      const copy = NOTIFICATION_COPY.dailyPlan(incompleteTasks.length);
      pushIfEligible({
        key: `daily-plan:${dayStr}`,
        type: 'daily-plan',
        channelId: NOTIFICATION_CHANNELS.dailyPlan.id,
        fireAtMs: planMs,
        title: copy.title,
        body: copy.body,
        data: {
          type: 'daily-plan',
          date: dayStr,
          screen: 'Today',
        },
      });
    }
  }

  // 3. Overdue task nudges (30 min after task ends, plus single catch-up nudge if recently slipped)
  if (settings.overdueEnabled) {
    const alreadySlipped: Task[] = [];
    for (const task of incompleteTasks) {
      const endIso = task.scheduledEndTime || task.scheduled_end;
      const startIso = task.scheduledStartTime || task.scheduled_start;
      const refIso = endIso || startIso;
      if (!refIso) continue;
      const refMs = new Date(refIso).getTime();
      if (Number.isNaN(refMs)) continue;

      const nudgeMs = refMs + 30 * 60_000;
      if (nudgeMs > minFireMs) {
        const copy = NOTIFICATION_COPY.overdueNudge(1, task.title);
        pushIfEligible({
          key: `overdue:${task.id}`,
          type: 'overdue',
          channelId: NOTIFICATION_CHANNELS.overdue.id,
          fireAtMs: nudgeMs,
          title: copy.title,
          body: copy.body,
          data: {
            type: 'overdue',
            taskId: task.id,
            screen: 'Today',
          },
        });
      } else if (refMs >= nowMs - 8 * 3_600_000 && refMs <= nowMs) {
        alreadySlipped.push(task);
      }
    }

    if (alreadySlipped.length > 0) {
      const copy = NOTIFICATION_COPY.overdueNudge(alreadySlipped.length, alreadySlipped[0]?.title);
      pushIfEligible({
        key: `overdue-batch:${baseDate}`,
        type: 'overdue',
        channelId: NOTIFICATION_CHANNELS.overdue.id,
        fireAtMs: nowMs + 10 * 60_000,
        title: copy.title,
        body: copy.body,
        data: {
          type: 'overdue',
          screen: 'Today',
        },
      });
    }
  }

  return items
    .sort((a, b) => a.fireAtMs - b.fireAtMs)
    .slice(0, MAX_PLANNED_NOTIFICATIONS);
}
