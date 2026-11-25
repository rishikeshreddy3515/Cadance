import type { CalendarEvent } from '../types/calendar.ts';
import {
  getDeviceTimezone,
  shiftDateString,
  zonedDateTimeToUtcIso,
} from './timezone.ts';

export const MAX_TIMETABLE_FILE_BYTES = 8 * 1024 * 1024;

export interface TimetableClassDraft {
  id: string;
  title: string;
  dayOfWeek: number; // 0=Sun..6=Sat
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  location?: string;
  instructor?: string;
  confidence: number;
  issue?: string;
}

export interface TimetableClassException {
  title?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  instructor?: string;
}

export interface TimetableClassSeries {
  id: string;
  userId?: string;
  seriesId: string;
  title: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  location?: string;
  instructor?: string;
  semesterStart: string; // YYYY-MM-DD
  semesterEnd: string;   // YYYY-MM-DD
  timeZone: string;
  skippedDates: string[];
  exceptions: Record<string, TimetableClassException>;
  color?: string;
}

/**
 * Parses 12-hour or 24-hour time strings ("9:30 AM", "2:15pm", "14:00") into canonical "HH:MM".
 */
export function normalizeTimeTo24Hour(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\./g, ':');
  const m = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;

  let hour = parseInt(m[1], 10);
  const minute = m[2] ? parseInt(m[2], 10) : 0;
  const meridiem = m[3]?.toLowerCase();

  if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute > 59) return null;

  if (meridiem === 'pm') {
    if (hour < 1 || hour > 12) return null;
    if (hour !== 12) hour += 12;
  } else if (meridiem === 'am') {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function extractTimeRange(rawCell: string): { startTime: string; endTime: string } | null {
  if (!rawCell || typeof rawCell !== 'string') return null;
  const parts = rawCell.split(/\s*[-–—to]+\s*/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;

  let startPart = parts[0];
  const endPart = parts[1];
  // Inherit AM/PM from endPart when written like "1:30 - 3:00 PM"
  const endMeridiem = endPart.match(/\b(am|pm)\b/i)?.[1];
  if (endMeridiem && !/\b(am|pm)\b/i.test(startPart)) {
    startPart = `${startPart} ${endMeridiem}`;
  }

  const startTime = normalizeTimeTo24Hour(startPart);
  const endTime = normalizeTimeTo24Hour(endPart);
  if (!startTime || !endTime) return null;
  return { startTime, endTime };
}

export function parseDayOfWeekToken(raw?: string | number | null): number[] {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 6) {
    return [raw];
  }
  if (!raw || typeof raw !== 'string') return [];
  const lower = raw.toLowerCase().trim();

  if (/^(mwf|mon\/wed\/fri)$/.test(lower)) return [1, 3, 5];
  if (/^(tth|tr|tue\/thu)$/.test(lower)) return [2, 4];

  const days: number[] = [];
  const tokenMap: [RegExp, number][] = [
    [/\b(sun|sunday)\b/, 0],
    [/\b(mon|monday|m)\b/, 1],
    [/\b(tue|tues|tuesday|tu)\b/, 2],
    [/\b(wed|wednesday|w)\b/, 3],
    [/\b(thu|thur|thurs|thursday|th)\b/, 4],
    [/\b(fri|friday|f)\b/, 5],
    [/\b(sat|saturday|sa)\b/, 6],
  ];

  for (const [re, dow] of tokenMap) {
    if (re.test(lower)) {
      days.push(dow);
    }
  }

  if (days.length === 0 && /^[0-6]$/.test(lower)) {
    days.push(Number(lower));
  }

  return [...new Set(days)];
}

export function parseCsvToGrid(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === '\t') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function validateTimetableDraft(draft: TimetableClassDraft): TimetableClassDraft {
  const [sh, sm] = draft.startTime.split(':').map(Number);
  const [eh, em] = draft.endTime.split(':').map(Number);
  const validStart = !Number.isNaN(sh) && sh >= 0 && sh <= 23 && sm >= 0 && sm <= 59;
  const validEnd = !Number.isNaN(eh) && eh >= 0 && eh <= 23 && em >= 0 && em <= 59;

  if (!validStart || !validEnd) {
    return {
      ...draft,
      confidence: 0.25,
      issue: 'Invalid time format (must be HH:MM 00:00–23:59).',
    };
  }

  if (eh * 60 + em <= sh * 60 + sm) {
    return {
      ...draft,
      confidence: Math.min(draft.confidence, 0.35),
      issue: 'End time must be after start time.',
    };
  }

  return {
    ...draft,
    issue: draft.confidence < 0.65 ? 'Low confidence — verify details.' : undefined,
  };
}

/**
 * Deterministic spreadsheet parser: extracts classes without burning AI calls when clean headers match
 * either row-per-class format ("Course | Day | Start | End | Room") or day-matrix format ("Time | Mon | Tue...").
 */
export function tryDirectStructuredGridParse(
  grid: unknown[][]
): { confident: boolean; classes: TimetableClassDraft[] } {
  const cleanRows = (grid || [])
    .map((r) => (Array.isArray(r) ? r.map((c) => (c == null ? '' : String(c).trim())) : []))
    .filter((r) => r.some((cell) => cell.length > 0));

  if (cleanRows.length < 2) {
    return { confident: false, classes: [] };
  }

  const header = cleanRows[0].map((h) => h.toLowerCase());

  // Shape A: Column-based table ("Title/Course/Subject", "Day", "Start/Time", optional "End", "Location/Room", "Instructor")
  const titleIdx = header.findIndex((h) => /title|course|class|subject|module/.test(h));
  const dayIdx = header.findIndex((h) => /\bday\b|weekday/.test(h));
  const timeIdx = header.findIndex((h) => h === 'time' || /time\s*slot|hours/.test(h));
  const startIdx = header.findIndex((h) => /start|from|begin/.test(h));
  const endIdx = header.findIndex((h) => /\bend\b|until|\bto\b/.test(h));

  if (titleIdx !== -1 && dayIdx !== -1 && (timeIdx !== -1 || (startIdx !== -1 && endIdx !== -1))) {
    const locIdx = header.findIndex((h) => /room|loc|place|hall|venue/.test(h));
    const instIdx = header.findIndex((h) => /inst|prof|teach|faculty/.test(h));
    const classes: TimetableClassDraft[] = [];

    for (let r = 1; r < cleanRows.length; r++) {
      const row = cleanRows[r];
      const title = row[titleIdx] || '';
      const dows = parseDayOfWeekToken(row[dayIdx]);
      if (!title || dows.length === 0) continue;

      let startTime: string | null = null;
      let endTime: string | null = null;

      if (startIdx !== -1 && endIdx !== -1) {
        startTime = normalizeTimeTo24Hour(row[startIdx]);
        endTime = normalizeTimeTo24Hour(row[endIdx]);
      } else if (timeIdx !== -1) {
        const range = extractTimeRange(row[timeIdx]);
        if (range) {
          startTime = range.startTime;
          endTime = range.endTime;
        }
      }

      if (!startTime || !endTime) continue;

      for (const dow of dows) {
        classes.push(
          validateTimetableDraft({
            id: `draft-${r}-${dow}-${classes.length}`,
            title,
            dayOfWeek: dow,
            startTime,
            endTime,
            location: locIdx !== -1 ? row[locIdx] || undefined : undefined,
            instructor: instIdx !== -1 ? row[instIdx] || undefined : undefined,
            confidence: 0.96,
          })
        );
      }
    }

    if (classes.length > 0 && classes.every((c) => !c.issue)) {
      return { confident: true, classes };
    }
  }

  // Shape B: Matrix format ("Time" col + day columns Mon..Sat, handling merged/empty blanks gracefully)
  const dayColumns: { col: number; dow: number }[] = [];
  for (let c = 0; c < header.length; c++) {
    if (c === timeIdx) continue;
    const dows = parseDayOfWeekToken(header[c]);
    if (dows.length === 1) {
      dayColumns.push({ col: c, dow: dows[0] });
    }
  }

  if (timeIdx !== -1 && dayColumns.length >= 2) {
    const classes: TimetableClassDraft[] = [];
    for (let r = 1; r < cleanRows.length; r++) {
      const row = cleanRows[r];
      const range = extractTimeRange(row[timeIdx] || '');
      if (!range) continue;

      for (const { col, dow } of dayColumns) {
        const cellVal = row[col] || '';
        if (!cellVal || /^[-—free break lunch]+$/i.test(cellVal)) continue;

        const parts = cellVal.split(/\n|@|\(/).map((s) => s.replace(/\)$/, '').trim()).filter(Boolean);
        const title = parts[0] || cellVal;
        const location = parts[1] || undefined;

        classes.push(
          validateTimetableDraft({
            id: `draft-m-${r}-${dow}`,
            title,
            dayOfWeek: dow,
            startTime: range.startTime,
            endTime: range.endTime,
            location,
            confidence: 0.9,
          })
        );
      }
    }

    if (classes.length > 0 && classes.every((c) => !c.issue)) {
      return { confident: true, classes };
    }
  }

  return { confident: false, classes: [] };
}

export function formatGridAsPromptText(grid: unknown[][]): string {
  return (grid || [])
    .slice(0, 120)
    .map((row, idx) => {
      const cells = Array.isArray(row) ? row.map((c) => (c == null ? '' : String(c).trim())) : [];
      return `Row ${idx + 1}: ${cells.join(' | ')}`;
    })
    .filter((line) => line.length > 8)
    .join('\n')
    .slice(0, 30_000);
}

/**
 * Expands saved TimetableClassSeries entries into concrete locked CalendarEvents
 * for [startDateStr, endDateStr], respecting semester window, skipped dates & per-date edits.
 */
export function expandTimetableClassesForWindow(
  classes: TimetableClassSeries[],
  startDateStr: string,
  endDateStr: string,
  fallbackTimeZone: string = getDeviceTimezone()
): CalendarEvent[] {
  const expanded: CalendarEvent[] = [];
  if (!classes || classes.length === 0 || endDateStr < startDateStr) {
    return expanded;
  }

  let cursor = startDateStr;
  for (let dayGuard = 0; dayGuard < 366 && cursor <= endDateStr; dayGuard++) {
    const [y, m, d] = cursor.split('-').map(Number);
    const dow = new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();

    for (const cls of classes) {
      if (cursor < cls.semesterStart || cursor > cls.semesterEnd) continue;
      if (cls.dayOfWeek !== dow) continue;
      if (Array.isArray(cls.skippedDates) && cls.skippedDates.includes(cursor)) continue;

      const override = cls.exceptions?.[cursor];
      const title = override?.title || cls.title;
      const startHHMM = override?.startTime || cls.startTime;
      const endHHMM = override?.endTime || cls.endTime;
      const location = override?.location ?? cls.location;
      const instructor = override?.instructor ?? cls.instructor;
      const tz = cls.timeZone || fallbackTimeZone;

      const startUtcIso = zonedDateTimeToUtcIso(cursor, startHHMM, tz);
      let endUtcIso = zonedDateTimeToUtcIso(cursor, endHHMM, tz);
      if (new Date(endUtcIso).getTime() <= new Date(startUtcIso).getTime()) {
        endUtcIso = new Date(new Date(startUtcIso).getTime() + 50 * 60_000).toISOString();
      }

      const descParts: string[] = [];
      if (instructor) descParts.push(`Instructor: ${instructor}`);
      descParts.push('Weekly Timetable Class');

      expanded.push({
        id: `tt-${cls.id}-${cursor}`,
        calendarId: 'cal-work',
        source: 'internal',
        title,
        description: descParts.join(' · '),
        startTime: startUtcIso,
        endTime: endUtcIso,
        isAllDay: false,
        isLocked: true,
        category: 'learning',
        color: cls.color || '#6366F1',
        location,
        metadata: {
          timetableClassId: cls.id,
          seriesId: cls.seriesId,
          occurrenceDate: cursor,
          instructor,
        },
      });
    }

    cursor = shiftDateString(cursor, 1);
  }

  return expanded;
}
