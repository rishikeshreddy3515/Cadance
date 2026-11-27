import { calculateCircadianPhases, isHourInWindow } from '../engine/circadianEngine.ts';
import type { CadenceActivity } from '../theme/colors.ts';
import type { RoutineModel } from '../types/energy.ts';
import type { Task, TaskEnergyDemand, TaskPriority, TaskRepeatRule } from '../types/task.ts';
import {
  addMinutesToTime,
  getDeviceTimezone,
  getLocalDateString,
  timeToDecimalHour,
  utcIsoToLocalParts,
  zonedDateTimeToUtcIso,
} from './timezone.ts';

export interface TaskEditFormInput {
  title: string;
  description?: string;
  category: CadenceActivity;
  priority: TaskPriority;
  requiredEnergy: TaskEnergyDemand;
  projectId?: string;
  labelIds: string[];
  durationMinutes: number;
  dueDate?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  isScheduled: boolean;
  repeatRule?: TaskRepeatRule;
}

export interface ScheduleConflictSlot {
  id?: string;
  title: string;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
}

export interface ConflictDetectionResult {
  hasConflict: boolean;
  conflictingTitles: string[];
  summary: string | null;
}

export function isValidDateStr(dateStr?: string | null): boolean {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeHHMM(timeStr?: string | null): boolean {
  if (!timeStr || !/^\d{1,2}:\d{2}$/.test(timeStr.trim())) return false;
  const [h, m] = timeStr.trim().split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function normalizeHHMM(timeStr: string): string {
  const [h, m] = timeStr.trim().split(':').map(Number);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildTaskEditPatch(
  existing: Task,
  input: TaskEditFormInput,
  routine: RoutineModel,
  timeZone: string = getDeviceTimezone()
): {
  updates: Partial<Task> & { clearSchedule?: boolean };
  startUtcIso?: string;
  endUtcIso?: string;
  isInPeak: boolean;
} {
  const durationMin = Math.max(5, Math.min(480, Math.round(input.durationMinutes || 30)));
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description?.trim() || undefined;
  const fallbackDate = getLocalDateString(new Date(), timeZone);
  const effectiveDueDate = isValidDateStr(input.dueDate) ? input.dueDate : fallbackDate;

  let startUtcIso: string | undefined;
  let endUtcIso: string | undefined;
  let isInPeak = false;

  if (input.isScheduled && isValidTimeHHMM(input.scheduledTime)) {
    const targetDate = isValidDateStr(input.scheduledDate)
      ? input.scheduledDate!
      : effectiveDueDate!;
    const cleanTime = normalizeHHMM(input.scheduledTime!);
    startUtcIso = zonedDateTimeToUtcIso(targetDate, cleanTime, timeZone);
    const startMs = new Date(startUtcIso).getTime();
    endUtcIso = new Date(startMs + durationMin * 60_000).toISOString();

    const phases = calculateCircadianPhases(routine);
    const startH = timeToDecimalHour(cleanTime);
    const peakStartH = timeToDecimalHour(phases.morningPeakFocus.start);
    const peakEndH = timeToDecimalHour(phases.morningPeakFocus.end);
    isInPeak = isHourInWindow(startH, peakStartH, peakEndH);
    void addMinutesToTime;
  }

  const updates: Partial<Task> & { clearSchedule?: boolean } = {
    title: cleanTitle,
    description: cleanDescription,
    taskCategory: input.category,
    task_category: input.category,
    category: input.category,
    priority: input.priority,
    requiredEnergy: input.requiredEnergy,
    required_energy: input.requiredEnergy,
    projectId: input.projectId || existing.projectId || 'proj-work',
    project_id: input.projectId || existing.projectId || 'proj-work',
    labelIds: [...input.labelIds],
    label_ids: [...input.labelIds],
    estimatedDurationMinutes: durationMin,
    durationMinutes: durationMin,
    duration_minutes: durationMin,
    dueDate: effectiveDueDate,
    due_date: effectiveDueDate,
    isInPeakWindow: isInPeak,
    is_in_peak_window: isInPeak,
    repeatRule: input.repeatRule ?? existing.repeatRule ?? 'none',
  };

  if (startUtcIso && endUtcIso) {
    const calId = existing.scheduledEventId || `event-task-${existing.id}`;
    updates.scheduledEventId = calId;
    updates.scheduled_event_id = calId;
    updates.scheduledStartTime = startUtcIso;
    updates.scheduledEndTime = endUtcIso;
    updates.scheduled_start = startUtcIso;
    updates.scheduled_end = endUtcIso;
  } else if (!input.isScheduled) {
    updates.clearSchedule = true;
    updates.scheduledEventId = undefined;
    updates.scheduled_event_id = undefined;
    updates.scheduledStartTime = undefined;
    updates.scheduledEndTime = undefined;
    updates.scheduled_start = undefined;
    updates.scheduled_end = undefined;
  }

  return { updates, startUtcIso, endUtcIso, isInPeak };
}

export function detectScheduleConflicts(
  targetStartUtcIso: string,
  durationMinutes: number,
  occupiedSlots: ScheduleConflictSlot[],
  excludeIds: string[] = [],
  timeZone: string = getDeviceTimezone()
): ConflictDetectionResult {
  const startMs = new Date(targetStartUtcIso).getTime();
  if (Number.isNaN(startMs)) {
    return { hasConflict: false, conflictingTitles: [], summary: null };
  }
  const endMs = startMs + Math.max(5, durationMinutes) * 60_000;
  const targetParts = utcIsoToLocalParts(targetStartUtcIso, timeZone);

  const excludeSet = new Set(excludeIds.filter(Boolean));
  const conflictingTitles: string[] = [];

  for (const slot of occupiedSlots) {
    if (slot.id && (excludeSet.has(slot.id) || excludeSet.has(`event-task-${slot.id}`))) {
      continue;
    }
    if (!slot.startTime) continue;

    let slotStartMs = new Date(slot.startTime).getTime();
    if (Number.isNaN(slotStartMs)) {
      const parts = utcIsoToLocalParts(slot.startTime, timeZone);
      if (!parts) continue;
      slotStartMs = new Date(zonedDateTimeToUtcIso(parts.dateStr, parts.hhmm, timeZone)).getTime();
    }

    let slotEndMs = slot.endTime ? new Date(slot.endTime).getTime() : Number.NaN;
    if (Number.isNaN(slotEndMs)) {
      slotEndMs = slotStartMs + (slot.durationMinutes || 30) * 60_000;
    }

    if (startMs < slotEndMs && endMs > slotStartMs) {
      conflictingTitles.push(slot.title || 'Scheduled block');
    }
  }

  if (conflictingTitles.length === 0) {
    return { hasConflict: false, conflictingTitles: [], summary: null };
  }

  const label = targetParts ? `${targetParts.hhmm}` : 'selected time';
  const summary =
    conflictingTitles.length === 1
      ? `Overlaps with "${conflictingTitles[0]}" around ${label}.`
      : `Overlaps with ${conflictingTitles.length} events (${conflictingTitles.slice(0, 2).join(', ')}) around ${label}.`;

  return {
    hasConflict: true,
    conflictingTitles,
    summary,
  };
}

export function buildDuplicatedTaskInput(source: Task): Partial<Task> {
  const baseTitle = source.title.replace(/\s*\(Copy\)$/i, '').trim() || 'Task';
  return {
    title: `${baseTitle} (Copy)`,
    description: source.description,
    projectId: source.projectId || 'proj-work',
    labelIds: Array.isArray(source.labelIds) ? [...source.labelIds] : [],
    priority: source.priority || 'medium',
    requiredEnergy: source.requiredEnergy || 'medium',
    estimatedDurationMinutes: source.durationMinutes || source.estimatedDurationMinutes || 30,
    durationMinutes: source.durationMinutes || source.estimatedDurationMinutes || 30,
    taskCategory: source.taskCategory || source.category || 'deep_work',
    dueDate: source.dueDate,
    scheduledStartTime: source.scheduledStartTime,
    scheduledEndTime: source.scheduledEndTime,
    source: 'manual',
    isCompleted: false,
  };
}
