/**
 * DST-Safe IANA Timezone & Wall-Clock Utilities
 * Pure TypeScript using standard ECMAScript Intl APIs.
 * No React Native runtime dependencies and no implicit Date.now() defaults inside math helpers.
 */

export interface LocalTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateStr: string;           // YYYY-MM-DD
  hhmm: string;              // HH:MM
  decimalHour: number;       // 0..23.9833
  minutesFromMidnight: number; // 0..1439
}

/**
 * Safely resolves the host device's IANA timezone identifier (e.g. "Asia/Kolkata", "America/New_York").
 * Falls back to "UTC" if unavailable or unsupported by the JS runtime.
 */
export function getDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimezone(tz)) {
      return tz;
    }
  } catch {
    // fallback
  }
  return 'UTC';
}

export function isValidTimezone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz?: string | null): string {
  if (tz && isValidTimezone(tz)) return tz;
  return getDeviceTimezone();
}

/**
 * Parses "HH:MM" or "HH:MM:SS" strings safely with wrap-around normalization.
 */
export function parseHHMM(
  timeStr?: string | null,
  fallback: string = '06:30'
): { hour: number; minute: number; hhmm: string; decimalHour: number } {
  const source = typeof timeStr === 'string' && timeStr.includes(':') ? timeStr.trim() : fallback;
  const parts = source.split(':');
  const rawH = Number(parts[0]);
  const rawM = Number(parts[1]);

  if (!Number.isFinite(rawH) || !Number.isFinite(rawM)) {
    if (source !== fallback) {
      return parseHHMM(fallback, '06:30');
    }
    return { hour: 6, minute: 30, hhmm: '06:30', decimalHour: 6.5 };
  }

  const totalMinutes = (((Math.round(rawH * 60 + rawM)) % 1440) + 1440) % 1440;
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  return {
    hour,
    minute,
    hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    decimalHour: hour + minute / 60,
  };
}

export function timeToDecimalHour(timeStr: string): number {
  return parseHHMM(timeStr).decimalHour;
}

/**
 * Converts a decimal hour (can be < 0 or >= 24) to normalized "HH:MM".
 * Rounds total minutes first to eliminate "09:60" boundary bugs.
 */
export function decimalHourToTime(hour: number): string {
  if (!Number.isFinite(hour)) return '09:00';
  const normalizedMinutes = (((Math.round(hour * 60)) % 1440) + 1440) % 1440;
  const h = Math.floor(normalizedMinutes / 60);
  const m = normalizedMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addMinutesToTime(time: string, mins: number): string {
  const { hour, minute } = parseHHMM(time, '00:00');
  const total = (((hour * 60 + minute + Math.round(mins)) % 1440) + 1440) % 1440;
  const newH = Math.floor(total / 60);
  const newM = total % 60;
  return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
}

export function minutesToHHMM(totalMinutes: number): string {
  const norm = (((Math.round(totalMinutes)) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Extracts wall-clock date/time parts for an instant `date` in `timeZone`.
 */
export function getLocalTimeParts(
  date: Date,
  timeZone: string = getDeviceTimezone()
): LocalTimeParts {
  const tz = normalizeTimezone(timeZone);
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const getNum = (type: Intl.DateTimeFormatPartTypes) => {
      const p = parts.find((item) => item.type === type)?.value;
      return p ? parseInt(p, 10) : 0;
    };

    const year = getNum('year');
    const month = getNum('month');
    const day = getNum('day');
    // Normalize hour: Intl can emit "24" for midnight in hour12:false on some ICU builds
    const hour = getNum('hour') % 24;
    const minute = getNum('minute');
    const second = getNum('second');

    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      dateStr: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      decimalHour: hour + minute / 60,
      minutesFromMidnight: hour * 60 + minute,
    };
  } catch {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const hour = date.getHours();
    const minute = date.getMinutes();
    const second = date.getSeconds();
    return {
      year,
      month,
      day,
      hour,
      minute,
      second,
      dateStr: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      decimalHour: hour + minute / 60,
      minutesFromMidnight: hour * 60 + minute,
    };
  }
}

export function getLocalDateString(
  date: Date,
  timeZone: string = getDeviceTimezone()
): string {
  return getLocalTimeParts(date, timeZone).dateStr;
}

/**
 * Returns timezone offset in milliseconds (UTC+offset = wall clock, e.g. IST +05:30 -> +19800000ms)
 */
export function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const tz = normalizeTimezone(timeZone);
  const parts = getLocalTimeParts(new Date(utcMs), tz);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  // Truncate sub-second precision of utcMs for exact delta
  const truncatedUtc = Math.floor(utcMs / 1000) * 1000;
  return asUtc - truncatedUtc;
}

/**
 * Converts a local wall-clock date ("YYYY-MM-DD") and time ("HH:MM") in `timeZone`
 * into an exact UTC ISO 8601 timestamp ("...Z"), correctly handling DST transitions.
 */
export function zonedDateTimeToUtcIso(
  dateStr: string,
  hhmm: string,
  timeZone: string = getDeviceTimezone()
): string {
  const tz = normalizeTimezone(timeZone);
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = parseInt(yStr || '2026', 10);
  const m = parseInt(mStr || '1', 10);
  const d = parseInt(dStr || '1', 10);
  const { hour, minute } = parseHHMM(hhmm, '09:00');

  const targetWallUtcMs = Date.UTC(y, m - 1, d, hour, minute, 0);
  const offset1 = getTimeZoneOffsetMs(targetWallUtcMs, tz);
  let candidateMs = targetWallUtcMs - offset1;
  const offset2 = getTimeZoneOffsetMs(candidateMs, tz);
  if (offset1 !== offset2) {
    candidateMs = targetWallUtcMs - offset2;
  }

  return new Date(candidateMs).toISOString();
}

/**
 * Parses either a full UTC/offset ISO timestamp OR a legacy naive wall-clock ISO string
 * (and defensively handles malformed double-"T" strings if any existed in local storage)
 * and projects it into the user's `timeZone`.
 */
export function utcIsoToLocalParts(
  isoOrLocal?: string | null,
  timeZone: string = getDeviceTimezone()
): LocalTimeParts | null {
  if (!isoOrLocal || typeof isoOrLocal !== 'string') return null;
  let trimmed = isoOrLocal.trim();
  if (!trimmed) return null;

  // Defensive repair of legacy malformed double-"T" string like "2026-11-25T09:10:00T08:30:00"
  const tMatches = trimmed.match(/T/g);
  if (tMatches && tMatches.length > 1) {
    const firstT = trimmed.indexOf('T');
    const lastT = trimmed.lastIndexOf('T');
    trimmed = `${trimmed.substring(0, firstT)}T${trimmed.substring(lastT + 1)}`;
  }

  // Has explicit timezone designator (Z or +/-HH:MM or +/-HHMM)
  const hasZone = /Z$|[+-]\d{2}:?\d{2}$/.test(trimmed);
  if (hasZone) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return getLocalTimeParts(parsed, timeZone);
  }

  // Naive local string "YYYY-MM-DDTHH:MM(:SS)?"
  const [datePart, timePart] = trimmed.split('T');
  if (!datePart || !/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return getLocalTimeParts(parsed, timeZone);
  }

  const [y, m, d] = datePart.split('-').map(Number);
  const { hour, minute, hhmm, decimalHour } = parseHHMM(timePart || '09:00', '09:00');
  return {
    year: y,
    month: m,
    day: d,
    hour,
    minute,
    second: 0,
    dateStr: datePart,
    hhmm,
    decimalHour,
    minutesFromMidnight: hour * 60 + minute,
  };
}

/**
 * Computes exact UTC ISO start/end boundaries covering a full calendar day in `timeZone`.
 */
export function getLocalDayUtcBounds(
  dateStr: string,
  timeZone: string = getDeviceTimezone()
): { startUtcIso: string; endUtcIso: string } {
  const startUtcIso = zonedDateTimeToUtcIso(dateStr, '00:00', timeZone);
  const startMs = new Date(startUtcIso).getTime();
  // Walk to local next day 00:00 to stay exact across 23h/25h DST days
  const [y, m, d] = dateStr.split('-').map(Number);
  const nextDayDate = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  const nextDateStr = `${nextDayDate.getUTCFullYear()}-${String(nextDayDate.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDayDate.getUTCDate()).padStart(2, '0')}`;
  const nextDayStartUtcIso = zonedDateTimeToUtcIso(nextDateStr, '00:00', timeZone);
  const endMs = Math.max(startMs + 1, new Date(nextDayStartUtcIso).getTime() - 1);
  return {
    startUtcIso,
    endUtcIso: new Date(endMs).toISOString(),
  };
}

/**
 * Adds or subtracts calendar days from a YYYY-MM-DD string cleanly without DST drift.
 */
export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
