import type { CalendarEvent } from '../types/calendar.ts';
import type { Task } from '../types/task.ts';
import { getCategoryPlainLabel, parseHHMMToMinutes, type TodayScheduleItem } from './todaySummary.ts';
import { formatTimeForDisplay } from './timePickerUtils.ts';
import { addMinutesToTime, shiftDateString, utcIsoToLocalParts } from './timezone.ts';
import { expandTimetableClassesForWindow, type TimetableClassSeries } from './timetableParser.ts';

export interface WeekDaySchedule {
  dateStr: string;
  isToday: boolean;
  shortDayLabel: string;
  dayNumberLabel: string;
  fullDateLabel: string;
  taskCount: number;
  classCount: number;
  items: TodayScheduleItem[];
}

export function getDayOfWeekUtc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1)).getUTCDay();
}

export function getWeekdayShortLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  try {
    return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  } catch {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return names[dt.getUTCDay()] || '';
  }
}

export function getDayOfMonthLabel(dateStr: string): string {
  const parts = dateStr.split('-');
  const day = Number(parts[2]);
  return Number.isFinite(day) ? String(day) : '';
}

export function getMonthDayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  try {
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  } catch {
    return dateStr;
  }
}

export function formatPlannedTasksCount(count: number): string {
  if (count <= 0) return 'No tasks planned';
  if (count === 1) return '1 task planned';
  return `${count} tasks planned`;
}

export function doesRepeatApplyToDate(
  task: Task,
  anchorDateStr: string,
  targetDateStr: string
): boolean {
  const rule = task.repeatRule || 'none';
  if (rule === 'none' || targetDateStr <= anchorDateStr) return false;
  const targetDow = getDayOfWeekUtc(targetDateStr);
  if (rule === 'daily') return true;
  if (rule === 'weekdays') return targetDow >= 1 && targetDow <= 5;
  if (rule === 'weekly') return targetDow === getDayOfWeekUtc(anchorDateStr);
  return false;
}

export function buildWeekDaysSummary(params: {
  todayStr: string;
  tasks: Task[];
  calendarEvents: CalendarEvent[];
  timetableClasses: TimetableClassSeries[];
  timeZone: string;
  numDays?: number;
}): WeekDaySchedule[] {
  const { todayStr, tasks, calendarEvents, timetableClasses, timeZone, numDays = 7 } = params;
  const endDateStr = shiftDateString(todayStr, Math.max(0, numDays - 1));
  const expandedClasses = expandTimetableClassesForWindow(
    timetableClasses,
    todayStr,
    endDateStr,
    timeZone
  );

  const days: WeekDaySchedule[] = [];

  for (let offset = 0; offset < numDays; offset++) {
    const dateStr = shiftDateString(todayStr, offset);
    const items: TodayScheduleItem[] = [];
    const seenTaskIds = new Set<string>();
    let taskCount = 0;
    let classCount = 0;

    for (const task of tasks) {
      if (task.isCompleted) continue;
      const rawStart = task.scheduledStartTime || task.scheduled_start;
      if (!rawStart) continue;
      const localStart = utcIsoToLocalParts(rawStart, timeZone);
      if (!localStart) continue;

      const matchesExactDate = localStart.dateStr === dateStr;
      const matchesRepeat =
        !matchesExactDate && doesRepeatApplyToDate(task, localStart.dateStr, dateStr);
      if (!matchesExactDate && !matchesRepeat) continue;

      if (seenTaskIds.has(task.id)) continue;
      seenTaskIds.add(task.id);

      const duration = Math.max(5, task.durationMinutes || task.estimatedDurationMinutes || 30);
      const localEnd = task.scheduledEndTime
        ? utcIsoToLocalParts(task.scheduledEndTime, timeZone)
        : null;
      const endTime = localEnd?.hhmm || addMinutesToTime(localStart.hhmm, duration);
      const cat = task.taskCategory || task.category || 'deep_work';
      const startMin = parseHHMMToMinutes(localStart.hhmm);
      const endMin = Math.max(startMin + 5, parseHHMMToMinutes(endTime));

      taskCount++;
      items.push({
        id: matchesRepeat ? `task-${task.id}-rep-${dateStr}` : `task-${task.id}`,
        kind: 'task',
        task,
        title: task.title,
        category: cat,
        categoryLabel: getCategoryPlainLabel(cat),
        startTime: localStart.hhmm,
        endTime,
        startMinutes: startMin,
        endMinutes: endMin,
      });
    }

    for (const ev of [...expandedClasses, ...calendarEvents]) {
      if (ev.isAllDay || ev.id.startsWith('event-task-')) continue;
      const localStart = utcIsoToLocalParts(ev.startTime, timeZone);
      if (!localStart || localStart.dateStr !== dateStr) continue;
      const isTimetable = ev.id.startsWith('tt-');
      const localEnd = ev.endTime ? utcIsoToLocalParts(ev.endTime, timeZone) : null;
      const endTime = localEnd?.hhmm || addMinutesToTime(localStart.hhmm, 60);
      const cat = ev.category || 'learning';
      const startMin = parseHHMMToMinutes(localStart.hhmm);
      const endMin = Math.max(startMin + 5, parseHHMMToMinutes(endTime));

      if (isTimetable) {
        classCount++;
      }

      items.push({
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

    items.sort((a, b) => a.startMinutes - b.startMinutes || a.title.localeCompare(b.title));

    const isToday = offset === 0;
    const weekdayShort = getWeekdayShortLabel(dateStr);
    const monthDay = getMonthDayLabel(dateStr);

    days.push({
      dateStr,
      isToday,
      shortDayLabel: isToday ? 'Today' : weekdayShort,
      dayNumberLabel: getDayOfMonthLabel(dateStr),
      fullDateLabel: isToday ? `Today · ${monthDay}` : `${weekdayShort} · ${monthDay}`,
      taskCount,
      classCount,
      items,
    });
  }

  return days;
}

export function formatTimeRange(
  startHHMM: string,
  endHHMM: string,
  use24Hour: boolean
): string {
  return `${formatTimeForDisplay(startHHMM, use24Hour)} - ${formatTimeForDisplay(endHHMM, use24Hour)}`;
}
