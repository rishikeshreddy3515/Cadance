import {
  calculateCircadianPhases,
  energy,
  normalizeRoutineProfile,
} from '../engine/circadianEngine.ts';
import type { BoostOption, DailyBiometrics, RoutineModel } from '../types/energy.ts';
import type { Task } from '../types/task.ts';
import { addMinutesToTime, utcIsoToLocalParts } from './timezone.ts';
import { formatTimeForDisplay } from './timePickerUtils.ts';

export interface TodayScheduleItem {
  id: string;
  kind: 'task' | 'class' | 'event';
  task?: Task;
  timetableClassId?: string;
  occurrenceDate?: string;
  title: string;
  category: string;
  categoryLabel: string;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  location?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  deep_work: 'Focus',
  creative_work: 'Creative',
  learning: 'Learning',
  exercise: 'Exercise',
  recovery: 'Recovery',
  meals: 'Meals',
  administration: 'Admin',
  personal: 'Personal',
};

export function getCategoryPlainLabel(category?: string): string {
  if (!category) return 'Task';
  return CATEGORY_LABELS[category] || category.replace(/_/g, ' ');
}

export function getTimeGreeting(decimalHour: number): string {
  const h = ((decimalHour % 24) + 24) % 24;
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export interface GreetingSegment {
  text: string;
  bold?: boolean;
}

/**
 * The Today headline after "Good morning.": how much is left and what the user's energy is
 * doing next, with the facts in bold. Built only from the agenda and the routine.
 */
export function buildTodayHeadline(params: {
  remainingTaskCount: number;
  hour: number;
  routine: RoutineModel;
  boosts?: BoostOption[];
  biometrics?: DailyBiometrics | null;
  use24Hour?: boolean;
}): GreetingSegment[] {
  const { remainingTaskCount, hour, routine, boosts = [], biometrics = null, use24Hour } = params;
  const ev = energy(hour, routine, boosts, biometrics);
  const phases = calculateCircadianPhases(routine);
  const w = normalizeRoutineProfile(routine);
  const fmt = (hhmm: string) => formatTimeForDisplay(hhmm, use24Hour);

  const out: GreetingSegment[] =
    remainingTaskCount === 0
      ? [{ text: 'Nothing left on today' }]
      : [
          { text: 'You have ' },
          { text: `${remainingTaskCount} ${remainingTaskCount === 1 ? 'task' : 'tasks'}`, bold: true },
          { text: ' left' },
        ];

  const toPeak = ((w.peakStart - hour) % 24 + 24) % 24;
  const toSecond = ((w.secondWindStart - hour) % 24 + 24) % 24;
  const toSleep = ((w.sleepHour - hour) % 24 + 24) % 24;

  switch (ev.phaseKey) {
    case 'peak':
      out.push({ text: ', and this is your ' }, { text: 'best focus', bold: true }, { text: ' until ' }, { text: fmt(phases.morningPeakFocus.end), bold: true });
      break;
    case 'slump':
      out.push({ text: '. Energy dips until ' }, { text: fmt(phases.postprandialDip.end), bold: true });
      break;
    case 'second_wind':
      out.push({ text: ', with a ' }, { text: 'second boost', bold: true }, { text: ' until ' }, { text: fmt(phases.afternoonPeak.end), bold: true });
      break;
    case 'wind_down':
    case 'sleep':
      out.push({ text: '. Time to ' }, { text: 'wind down', bold: true });
      break;
    default:
      if (toPeak < toSleep) {
        out.push({ text: '. Best focus at ' }, { text: fmt(phases.morningPeakFocus.start), bold: true });
      } else if (toSecond < toSleep) {
        out.push({ text: '. Second boost at ' }, { text: fmt(phases.afternoonPeak.start), bold: true });
      } else {
        out.push({ text: '. Time to ' }, { text: 'wind down', bold: true });
      }
  }
  out.push({ text: '.' });
  return out;
}

export function parseHHMMToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function formatTimeUntilStart(
  startMinutes: number,
  nowMinutes: number,
  use24Hour: boolean = true
): string {
  const diff = Math.round(startMinutes - nowMinutes);
  if (diff >= -5 && diff <= 2) {
    return 'Starting now';
  }
  if (diff > 2 && diff < 60) {
    return `In ${diff} min`;
  }
  if (diff >= 60) {
    const hrs = Math.floor(diff / 60);
    const rem = diff % 60;
    return rem > 0 ? `In ${hrs}h ${rem}m` : `In ${hrs}h`;
  }
  const hhmm = `${String(Math.floor(startMinutes / 60) % 24).padStart(2, '0')}:${String(startMinutes % 60).padStart(2, '0')}`;
  return `Scheduled for ${formatTimeForDisplay(hhmm, use24Hour)}`;
}

export function getPlainEnergyWhySentence(
  hour: number,
  routine: RoutineModel,
  boosts: BoostOption[] = [],
  biometrics: DailyBiometrics | null = null,
  use24Hour: boolean = true
): string {
  const ev = energy(hour, routine, boosts, biometrics);
  const phases = calculateCircadianPhases(routine);
  const w = normalizeRoutineProfile(routine);
  const wakeStr = formatTimeForDisplay(
    `${String(Math.floor(w.wakeHour) % 24).padStart(2, '0')}:${String(Math.round((w.wakeHour % 1) * 60) % 60).padStart(2, '0')}`,
    use24Hour
  );

  switch (ev.phaseKey) {
    case 'peak':
      return `Your focus is naturally at its highest until ${formatTimeForDisplay(phases.morningPeakFocus.end, use24Hour)}.`;
    case 'slump':
      return `Energy usually dips in this window until ${formatTimeForDisplay(phases.postprandialDip.end, use24Hour)}, so lighter tasks feel easier.`;
    case 'second_wind':
      return `You are in a steady afternoon boost until ${formatTimeForDisplay(phases.afternoonPeak.end, use24Hour)}.`;
    case 'cortisol':
      return `You are warming up after waking; your best focus window starts at ${formatTimeForDisplay(phases.morningPeakFocus.start, use24Hour)}.`;
    case 'wind_down':
      return `Your body is winding down for sleep. Your next best focus window starts tomorrow at ${formatTimeForDisplay(phases.morningPeakFocus.start, use24Hour)}.`;
    case 'sleep':
      return `This is your rest window. Your wake time is set to ${wakeStr}.`;
    default: {
      const toPeak = ((w.peakStart - hour) % 24 + 24) % 24;
      const toSecond = ((w.secondWindStart - hour) % 24 + 24) % 24;
      const toSleep = ((w.sleepHour - hour) % 24 + 24) % 24;
      if (toPeak < toSleep) {
        return `Your energy is steady. Best focus window opens at ${formatTimeForDisplay(phases.morningPeakFocus.start, use24Hour)}.`;
      }
      if (toSecond < toSleep) {
        return `Your energy is steady, with a second boost coming at ${formatTimeForDisplay(phases.afternoonPeak.start, use24Hour)}.`;
      }
      return `Your energy is tapering toward bedtime. Your next best focus window starts tomorrow at ${formatTimeForDisplay(phases.morningPeakFocus.start, use24Hour)}.`;
    }
  }
}

export function buildTodayAgenda(params: {
  tasks: Task[];
  events: {
    id: string;
    title: string;
    startTime: string;
    endTime?: string;
    isAllDay?: boolean;
    category?: string;
    location?: string;
    metadata?: { timetableClassId?: string; occurrenceDate?: string };
  }[];
  todayStr: string;
  timeZone: string;
  activeFocusTaskId?: string | null;
}): {
  upNextTask: TodayScheduleItem | null;
  laterToday: TodayScheduleItem[];
  unscheduledTodayCount: number;
} {
  const { tasks, events, todayStr, timeZone, activeFocusTaskId } = params;

  const taskItems: TodayScheduleItem[] = [];
  let unscheduledCount = 0;

  for (const t of tasks) {
    if (t.isCompleted) continue;
    const rawStart = t.scheduledStartTime || t.scheduled_start;
    if (!rawStart) {
      if (!t.dueDate || t.dueDate === todayStr) {
        unscheduledCount++;
      }
      continue;
    }
    const localStart = utcIsoToLocalParts(rawStart, timeZone);
    if (!localStart || localStart.dateStr !== todayStr) continue;
    const duration = Math.max(5, t.durationMinutes || t.estimatedDurationMinutes || 30);
    const localEnd = t.scheduledEndTime
      ? utcIsoToLocalParts(t.scheduledEndTime, timeZone)
      : null;
    const endTime = localEnd?.hhmm || addMinutesToTime(localStart.hhmm, duration);
    const cat = t.taskCategory || t.category || 'deep_work';
    const startMin = parseHHMMToMinutes(localStart.hhmm);
    const endMin = Math.max(startMin + 5, parseHHMMToMinutes(endTime));

    taskItems.push({
      id: `task-${t.id}`,
      kind: 'task',
      task: t,
      title: t.title,
      category: cat,
      categoryLabel: getCategoryPlainLabel(cat),
      startTime: localStart.hhmm,
      endTime,
      startMinutes: startMin,
      endMinutes: endMin,
    });
  }

  const fixedItems: TodayScheduleItem[] = [];
  for (const ev of events) {
    if (ev.isAllDay || ev.id.startsWith('event-task-')) continue;
    const localStart = utcIsoToLocalParts(ev.startTime, timeZone);
    if (!localStart || localStart.dateStr !== todayStr) continue;
    const isTimetable = ev.id.startsWith('tt-');
    const localEnd = ev.endTime ? utcIsoToLocalParts(ev.endTime, timeZone) : null;
    const endTime = localEnd?.hhmm || addMinutesToTime(localStart.hhmm, 60);
    const cat = ev.category || 'learning';
    const startMin = parseHHMMToMinutes(localStart.hhmm);
    const endMin = Math.max(startMin + 5, parseHHMMToMinutes(endTime));

    fixedItems.push({
      id: isTimetable ? ev.id : `ev-${ev.id}`,
      kind: isTimetable ? 'class' : 'event',
      timetableClassId: isTimetable ? ev.metadata?.timetableClassId : undefined,
      occurrenceDate: isTimetable ? ev.metadata?.occurrenceDate : undefined,
      title: ev.title,
      category: cat,
      categoryLabel: isTimetable ? 'Class' : getCategoryPlainLabel(cat),
      startTime: localStart.hhmm,
      endTime,
      startMinutes: startMin,
      endMinutes: endMin,
      location: ev.location,
    });
  }

  const sortedTasks = taskItems.sort((a, b) => a.startMinutes - b.startMinutes);

  let upNextTask: TodayScheduleItem | null = null;
  if (activeFocusTaskId) {
    upNextTask = sortedTasks.find((item) => item.task?.id === activeFocusTaskId) || null;
  }
  if (!upNextTask && sortedTasks.length > 0) {
    upNextTask = sortedTasks[0];
  }

  const remainingItems = [...sortedTasks.filter((item) => item.id !== upNextTask?.id), ...fixedItems].sort(
    (a, b) => a.startMinutes - b.startMinutes
  );

  return {
    upNextTask,
    laterToday: remainingItems,
    unscheduledTodayCount: unscheduledCount,
  };
}
