import type { Task } from '../types/task.ts';
import type { BiometricDataSource } from '../types/energy.ts';
import { getDeviceTimezone, utcIsoToLocalParts, zonedDateTimeToUtcIso } from './timezone.ts';

/**
 * Normalizes any timestamp (UTC ISO, zoned offset, naive wall-clock, or legacy malformed double-T)
 * into canonical UTC ISO string for Postgres TIMESTAMPTZ columns.
 */
export function normalizeTimestampForDb(
  ts?: string | null,
  timeZone: string = getDeviceTimezone()
): string | null {
  if (!ts || typeof ts !== 'string') return null;
  const trimmed = ts.trim();
  if (!trimmed) return null;

  if (/Z$|[+-]\d{2}:?\d{2}$/.test(trimmed) && (trimmed.match(/T/g)?.length || 0) <= 1) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  const parts = utcIsoToLocalParts(trimmed, timeZone);
  if (!parts) return null;
  return zonedDateTimeToUtcIso(parts.dateStr, parts.hhmm, timeZone);
}

/**
 * Next state of a failed queued mutation, or null to drop it. Offline failures never
 * count toward the limit, so a long time offline cannot discard queued work.
 */
export function nextRetryState<T extends { retryCount?: number }>(mut: T, err: unknown, maxRetries = 5): T | null {
  if (isTransientNetworkError(err)) return mut;
  const retryCount = (mut.retryCount || 0) + 1;
  return retryCount <= maxRetries ? { ...mut, retryCount } : null;
}

/**
 * Distinguishes transient offline/network errors (safe to queue in pendingTaskMutations)
 * from permanent SQL/RLS/constraint errors (must fail fast so UI rolls back and notifies user).
 */
export function isTransientNetworkError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  if (/^(22|23|42|PGRST)/.test(code)) {
    return false;
  }
  const msg = String(err.message || err || '').toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout') ||
    msg.includes('offline') ||
    msg.includes('failed to connect') ||
    msg.includes('econn') ||
    code === ''
  );
}

/**
 * Maps camelCase Task updates strictly into snake_case Supabase `public.tasks` columns.
 */
export function buildTaskDbUpdatePayload(
  updates: Partial<Task>,
  timeZone: string = getDeviceTimezone()
): Record<string, any> {
  const dbPayload: Record<string, any> = {};
  if (updates.title !== undefined) dbPayload.title = updates.title;
  if ('description' in updates) dbPayload.description = updates.description || null;
  if (updates.projectId !== undefined) dbPayload.project_id = updates.projectId;
  if (updates.labelIds !== undefined) dbPayload.label_ids = updates.labelIds;
  if (updates.priority !== undefined) {
    const p = updates.priority;
    dbPayload.priority = p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  }
  if (updates.requiredEnergy !== undefined) dbPayload.required_energy = updates.requiredEnergy;
  if (updates.estimatedDurationMinutes !== undefined) {
    dbPayload.estimated_duration_minutes = updates.estimatedDurationMinutes;
  }
  if (updates.actualMinutes !== undefined) dbPayload.actual_minutes = updates.actualMinutes;
  if (updates.dueDate !== undefined) dbPayload.due_date = updates.dueDate;
  if (updates.dueAt !== undefined) dbPayload.due_at = normalizeTimestampForDb(updates.dueAt, timeZone);
  if ((updates as any).clearSchedule === true) {
    dbPayload.scheduled_event_id = null;
    dbPayload.scheduled_start = null;
    dbPayload.scheduled_end = null;
  } else if (updates.scheduledEventId !== undefined) {
    dbPayload.scheduled_event_id = updates.scheduledEventId;
  }
  if ('calendarEventId' in updates || 'calendar_event_id' in updates) {
    dbPayload.calendar_event_id = updates.calendarEventId ?? updates.calendar_event_id ?? null;
  }
  if (updates.isCompleted !== undefined || updates.is_completed !== undefined) {
    const comp = updates.isCompleted ?? updates.is_completed;
    dbPayload.is_completed = comp;
    dbPayload.completed_at = comp ? new Date().toISOString() : null;
  }
  if ((updates as any).clearSchedule !== true && (updates.scheduledStartTime !== undefined || updates.scheduled_start !== undefined)) {
    dbPayload.scheduled_start = normalizeTimestampForDb(
      updates.scheduledStartTime || updates.scheduled_start,
      timeZone
    );
  }
  if ((updates as any).clearSchedule !== true && (updates.scheduledEndTime !== undefined || updates.scheduled_end !== undefined)) {
    dbPayload.scheduled_end = normalizeTimestampForDb(
      updates.scheduledEndTime || updates.scheduled_end,
      timeZone
    );
  }
  if (updates.is_in_peak_window !== undefined || updates.isInPeakWindow !== undefined) {
    dbPayload.is_in_peak_window = updates.is_in_peak_window ?? updates.isInPeakWindow;
  }
  if (updates.taskCategory !== undefined || updates.task_category !== undefined) {
    dbPayload.task_category = updates.taskCategory || updates.task_category;
  }
  if (
    updates.durationMinutes !== undefined ||
    updates.duration_minutes !== undefined ||
    updates.estimatedDurationMinutes !== undefined
  ) {
    dbPayload.duration_minutes =
      updates.durationMinutes || updates.duration_minutes || updates.estimatedDurationMinutes;
  }
  return dbPayload;
}

/**
 * Normalizes biometric source strictly so 'unavailable' / unknown never becomes 'measured'.
 */
export function normalizeBiometricSource(rawSource: unknown): BiometricDataSource {
  if (rawSource === 'measured' || rawSource === 'estimated' || rawSource === 'unavailable') {
    return rawSource;
  }
  return 'unavailable';
}
