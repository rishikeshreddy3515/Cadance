import { isHourInWindow } from '../engine/circadianEngine.ts';
import { isValidDateStr, isValidTimeHHMM, normalizeHHMM } from './taskEditing.ts';
import { addMinutesToTime, timeToDecimalHour } from './timezone.ts';

export function getDeviceUses24Hour(): boolean {
  try {
    const resolved = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions();
    if (resolved.hourCycle === 'h23' || resolved.hourCycle === 'h24') return true;
    if (resolved.hourCycle === 'h11' || resolved.hourCycle === 'h12') return false;
    if (typeof resolved.hour12 === 'boolean') return !resolved.hour12;
  } catch {
  }
  return true;
}

export function formatTimeForDisplay(hhmm: string, use24Hour: boolean = getDeviceUses24Hour()): string {
  const normalized = isValidTimeHHMM(hhmm) ? normalizeHHMM(hhmm) : '08:00';
  if (use24Hour) {
    return normalized;
  }
  const [hStr, mStr] = normalized.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}

export function formatDateForDisplay(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  try {
    return dt.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function parseHHMMToDate(hhmm: string, baseDate?: Date): Date {
  const d = baseDate ? new Date(baseDate.getTime()) : new Date();
  const normalized = isValidTimeHHMM(hhmm) ? normalizeHHMM(hhmm) : '08:00';
  const [h, m] = normalized.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

export function formatDateToHHMM(date: Date): string {
  const h = date.getHours();
  const m = date.getMinutes();
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseYYYYMMDDToDate(dateStr: string): Date {
  if (isValidDateStr(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
}

export function formatDateToYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export interface OvernightWindowValidation {
  valid: boolean;
  crossesMidnight: boolean;
  durationMinutes: number;
  error?: string;
}

export function validateOvernightWindow(
  startHHMM: string,
  endHHMM: string
): OvernightWindowValidation {
  if (!isValidTimeHHMM(startHHMM) || !isValidTimeHHMM(endHHMM)) {
    return {
      valid: false,
      crossesMidnight: false,
      durationMinutes: 0,
      error: 'Please pick valid start and end times.',
    };
  }
  const [sh, sm] = normalizeHHMM(startHHMM).split(':').map(Number);
  const [eh, em] = normalizeHHMM(endHHMM).split(':').map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (startMin === endMin) {
    return {
      valid: false,
      crossesMidnight: false,
      durationMinutes: 0,
      error: 'Start and end times cannot be identical.',
    };
  }
  const crossesMidnight = endMin < startMin;
  const durationMinutes = crossesMidnight ? 1440 - startMin + endMin : endMin - startMin;
  return {
    valid: true,
    crossesMidnight,
    durationMinutes,
  };
}

export function validateSameDayClassWindow(
  startHHMM: string,
  endHHMM: string
): { valid: boolean; durationMinutes: number; error?: string } {
  if (!isValidTimeHHMM(startHHMM) || !isValidTimeHHMM(endHHMM)) {
    return { valid: false, durationMinutes: 0, error: 'Please pick valid start and end times.' };
  }
  const [sh, sm] = normalizeHHMM(startHHMM).split(':').map(Number);
  const [eh, em] = normalizeHHMM(endHHMM).split(':').map(Number);
  const diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) {
    return {
      valid: false,
      durationMinutes: 0,
      error: 'End time must be after start time.',
    };
  }
  return { valid: true, durationMinutes: diff };
}

export function validateWakeAndBedtime(
  wakeHHMM: string,
  bedtimeHHMM: string
): { valid: boolean; crossesMidnight: boolean; sleepHours: number; error?: string } {
  const res = validateOvernightWindow(bedtimeHHMM, wakeHHMM);
  if (!res.valid) {
    return {
      valid: false,
      crossesMidnight: false,
      sleepHours: 0,
      error: 'Wake time and bedtime cannot be the same.',
    };
  }
  const sleepHours = Math.round((res.durationMinutes / 60) * 10) / 10;
  if (sleepHours < 3) {
    return {
      valid: false,
      crossesMidnight: !res.crossesMidnight,
      sleepHours,
      error: `That gives only ${sleepHours}h of sleep. Check your wake time or bedtime.`,
    };
  }
  if (sleepHours > 16) {
    return {
      valid: false,
      crossesMidnight: !res.crossesMidnight,
      sleepHours,
      error: `That gives ${sleepHours}h of sleep. Check AM/PM on your wake time or bedtime.`,
    };
  }
  const wakeMin = Math.round(timeToDecimalHour(wakeHHMM) * 60);
  const bedMin = Math.round(timeToDecimalHour(bedtimeHHMM) * 60);
  return {
    valid: true,
    crossesMidnight: bedMin < wakeMin,
    sleepHours,
  };
}

export function validateTaskWindowBeforeBedtime(
  scheduledTimeHHMM: string,
  durationMinutes: number,
  wakeHHMM: string,
  bedtimeHHMM: string,
  use24Hour: boolean = true
): { valid: boolean; error?: string } {
  if (!isValidTimeHHMM(scheduledTimeHHMM)) {
    return { valid: false, error: 'Please pick a valid start time.' };
  }
  const startNorm = normalizeHHMM(scheduledTimeHHMM);
  const wakeNorm = isValidTimeHHMM(wakeHHMM) ? normalizeHHMM(wakeHHMM) : '06:30';
  const bedNorm = isValidTimeHHMM(bedtimeHHMM) ? normalizeHHMM(bedtimeHHMM) : '22:30';

  const startHour = timeToDecimalHour(startNorm);
  const wakeHour = timeToDecimalHour(wakeNorm);
  const bedHour = timeToDecimalHour(bedNorm);

  if (Math.abs(wakeHour - bedHour) < 0.01) {
    return { valid: true };
  }

  const startsWhileAsleep = isHourInWindow(startHour, bedHour, wakeHour);
  if (startsWhileAsleep) {
    return {
      valid: false,
      error: `This time falls during your sleep window (${formatTimeForDisplay(bedNorm, use24Hour)} – ${formatTimeForDisplay(wakeNorm, use24Hour)}).`,
    };
  }

  const wakeToBedHours = ((bedHour - wakeHour) % 24 + 24) % 24;
  const startAfterWakeHours = ((startHour - wakeHour) % 24 + 24) % 24;
  const durationHours = Math.max(5, durationMinutes) / 60;

  if (startAfterWakeHours + durationHours > wakeToBedHours + 0.001) {
    const endHHMM = addMinutesToTime(startNorm, Math.max(5, Math.round(durationMinutes)));
    return {
      valid: false,
      error: `This task ends at ${formatTimeForDisplay(endHHMM, use24Hour)}, after your ${formatTimeForDisplay(bedNorm, use24Hour)} bedtime.`,
    };
  }

  return { valid: true };
}

export function validateSemesterDateRange(
  startDate: string,
  endDate: string
): { valid: boolean; error?: string } {
  if (!isValidDateStr(startDate) || !isValidDateStr(endDate)) {
    return { valid: false, error: 'Please select valid start and end dates.' };
  }
  if (endDate < startDate) {
    return { valid: false, error: 'Semester end date must be on or after the start date.' };
  }
  return { valid: true };
}

export function splitDurationMinutes(totalMinutes: number): { hours: number; minutes: number } {
  const safe = Math.max(5, Math.min(480, Math.round(totalMinutes || 30)));
  return {
    hours: Math.floor(safe / 60),
    minutes: safe % 60,
  };
}

export function combineHoursMinutes(hours: number, minutes: number): number {
  const raw = Math.max(0, hours) * 60 + Math.max(0, minutes);
  return Math.max(5, Math.min(480, raw));
}
