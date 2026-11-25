import { ACTIVITY_COLORS, type CadenceActivity } from '../theme/colors.ts';
import type { CalendarEvent } from '../types/calendar.ts';
import type { Task } from '../types/task.ts';
import {
  getDeviceTimezone,
  getLocalDateString,
  shiftDateString,
  utcIsoToLocalParts,
  zonedDateTimeToUtcIso,
} from './timezone.ts';

export const CADENCE_CALENDAR_MARKER = '[Cadence-Managed]';

export interface DeviceCalendarCandidate {
  id: string;
  title: string;
  source?: {
    name?: string;
    type?: string;
    isLocalAccount?: boolean;
  };
  ownerAccount?: string;
  allowsModifications?: boolean;
  isPrimary?: boolean;
  accessLevel?: string;
  color?: string;
}

export interface RawDeviceCalendarEvent {
  id: string;
  calendarId?: string;
  title?: string;
  notes?: string | null;
  description?: string | null;
  location?: string | null;
  startDate: string | Date;
  endDate: string | Date;
  allDay?: boolean;
  timeZone?: string | null;
  status?: string | null;
  recurrenceRule?: any;
  originalStartDate?: string | Date | null;
}

export function classifyEventCategory(title: string, description: string = ''): CadenceActivity {
  const text = `${title} ${description}`.toLowerCase();

  if (/gym|workout|run|stretch|yoga|lift|training|cardio|fitness/.test(text)) {
    return 'exercise';
  }
  if (/lunch|dinner|breakfast|meal|food|eat|restaurant/.test(text)) {
    return 'meals';
  }
  if (/rest|meditat|breathe|break|recharge|nap|sauna|walk/.test(text)) {
    return 'recovery';
  }
  if (/design|brainstorm|creative|figma|wireframe|art|concept|deck/.test(text)) {
    return 'creative_work';
  }
  if (/learn|study|lecture|course|tutorial|podcast|reading|book/.test(text)) {
    return 'learning';
  }
  if (/sync|standup|meeting|call|1:1|one-on-one|status|planning|admin|retro|weekly/.test(text)) {
    return 'administration';
  }
  if (/doctor|dentist|errand|flight|family|haircut|personal|appointment/.test(text)) {
    return 'personal';
  }
  return 'deep_work';
}

export function isGoogleDeviceCalendar(cal: DeviceCalendarCandidate): boolean {
  const srcType = (cal.source?.type || '').toLowerCase();
  const srcName = (cal.source?.name || '').toLowerCase();
  const owner = (cal.ownerAccount || '').toLowerCase();
  const isLocal = Boolean(cal.source?.isLocalAccount);
  if (isLocal) return false;
  return (
    srcType.includes('google') ||
    srcName.includes('google') ||
    srcName.includes('@gmail.com') ||
    owner.includes('@')
  );
}

export function isOwnerAccessCalendar(cal: DeviceCalendarCandidate): boolean {
  const level = (cal.accessLevel || '').toLowerCase();
  return level === 'owner' || level === 'root';
}

/**
 * Selects the best target device calendar:
 * 1. Saved user choice if present and writable
 * 2. Primary Google calendar with owner access
 * 3. Any writable Google calendar with owner access
 * 4. Device primary writable calendar
 * 5. First writable calendar
 */
export function selectPreferredDeviceCalendar(
  calendars: DeviceCalendarCandidate[],
  savedCalendarId?: string | null
): DeviceCalendarCandidate | null {
  const writable = calendars.filter((c) => c.allowsModifications !== false);
  if (writable.length === 0) return null;

  if (savedCalendarId) {
    const saved = writable.find((c) => c.id === savedCalendarId);
    if (saved) return saved;
  }

  const googlePrimaryOwner = writable.find(
    (c) => isGoogleDeviceCalendar(c) && isOwnerAccessCalendar(c) && Boolean(c.isPrimary)
  );
  if (googlePrimaryOwner) return googlePrimaryOwner;

  const googleAnyOwner = writable.find(
    (c) => isGoogleDeviceCalendar(c) && isOwnerAccessCalendar(c)
  );
  if (googleAnyOwner) return googleAnyOwner;

  const googleWritable = writable.find((c) => isGoogleDeviceCalendar(c));
  if (googleWritable) return googleWritable;

  const devicePrimary = writable.find((c) => Boolean(c.isPrimary));
  if (devicePrimary) return devicePrimary;

  return writable[0];
}

export function extractCadenceTaskIdFromNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const match = notes.match(/\[CadenceTask:([^\]]+)\]/);
  return match ? match[1] : null;
}

export function isCadenceManagedCalendarEvent(raw: {
  notes?: string | null;
  description?: string | null;
  id?: string;
}): boolean {
  const text = `${raw.notes || ''} ${raw.description || ''}`;
  return text.includes(CADENCE_CALENDAR_MARKER) || /\[CadenceTask:[^\]]+\]/.test(text);
}

export function buildCadenceCalendarNotes(task: Task): string {
  const cleanNotes = (task.description || '').trim();
  const statusTag = task.isCompleted ? '[Completed]' : '[Scheduled]';
  const marker = `${CADENCE_CALENDAR_MARKER} [CadenceTask:${task.id}] ${statusTag}`;
  return cleanNotes ? `${cleanNotes}\n\n${marker}` : marker;
}

export function buildDeviceEventPayloadForTask(
  task: Task,
  timeZone: string = getDeviceTimezone()
): {
  title: string;
  startDate: Date;
  endDate: Date;
  allDay: false;
  notes: string;
  timeZone: string;
} | null {
  const rawStart = task.scheduledStartTime || task.scheduled_start;
  if (!rawStart) return null;

  const startMs = new Date(rawStart).getTime();
  if (Number.isNaN(startMs)) return null;

  const rawEnd = task.scheduledEndTime || task.scheduled_end;
  const parsedEndMs = rawEnd ? new Date(rawEnd).getTime() : Number.NaN;
  const durationMin = Math.max(5, task.durationMinutes || task.estimatedDurationMinutes || 30);
  const endMs = !Number.isNaN(parsedEndMs) && parsedEndMs > startMs
    ? parsedEndMs
    : startMs + durationMin * 60_000;

  return {
    title: task.isCompleted ? `✓ ${task.title}` : task.title,
    startDate: new Date(startMs),
    endDate: new Date(endMs),
    allDay: false,
    notes: buildCadenceCalendarNotes(task),
    timeZone,
  };
}

function toIsoDateOnly(input: string | Date, fallbackTz: string): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    return getLocalDateString(new Date(), fallbackTz);
  }
  return getLocalDateString(d, fallbackTz);
}

/**
 * Converts a native `expo-calendar` event into Cadence's locked CalendarEvent model:
 * - Drops cancelled occurrences (`status === 'canceled' | 'cancelled'`).
 * - Drops Cadence-created events via marker to prevent read-back duplication loops.
 * - Normalizes all-day events cleanly across device timezones without UTC day shift.
 */
export function mapDeviceEventToCalendarEvent(
  raw: RawDeviceCalendarEvent,
  deviceTimeZone: string = getDeviceTimezone()
): CalendarEvent | null {
  const status = (raw.status || '').toLowerCase();
  if (status === 'canceled' || status === 'cancelled') {
    return null;
  }

  if (isCadenceManagedCalendarEvent(raw)) {
    return null;
  }

  const effectiveTz = raw.timeZone?.trim() || deviceTimeZone;
  const title = (raw.title || '').trim() || 'Calendar Event';
  const notes = (raw.notes || raw.description || '').trim();
  const category = classifyEventCategory(title, notes);

  let startUtcIso: string;
  let endUtcIso: string;

  if (raw.allDay) {
    const startDateStr = toIsoDateOnly(raw.startDate, effectiveTz);
    const rawEndD = raw.endDate instanceof Date ? raw.endDate : new Date(raw.endDate);
    let endDateStr = toIsoDateOnly(raw.endDate, effectiveTz);

    // Android CalendarContract stores all-day endDate as exclusive 00:00 of the next day (often UTC midnight)
    const endParts = utcIsoToLocalParts(rawEndD.toISOString(), effectiveTz);
    if (endParts && endParts.hhmm === '00:00' && endDateStr > startDateStr) {
      endDateStr = shiftDateString(endDateStr, -1);
    } else if (endDateStr < startDateStr) {
      endDateStr = startDateStr;
    }

    startUtcIso = zonedDateTimeToUtcIso(startDateStr, '00:00', effectiveTz);
    const endDayEndMs = new Date(zonedDateTimeToUtcIso(endDateStr, '23:59', effectiveTz)).getTime() + 59_000;
    endUtcIso = new Date(endDayEndMs).toISOString();
  } else {
    const startD = raw.startDate instanceof Date ? raw.startDate : new Date(raw.startDate);
    const endD = raw.endDate instanceof Date ? raw.endDate : new Date(raw.endDate);
    if (Number.isNaN(startD.getTime()) || Number.isNaN(endD.getTime())) {
      return null;
    }
    startUtcIso = startD.toISOString();
    endUtcIso = endD.getTime() > startD.getTime()
      ? endD.toISOString()
      : new Date(startD.getTime() + 30 * 60_000).toISOString();
  }

  const occurrenceKey = raw.originalStartDate
    ? `${raw.id}-${new Date(raw.originalStartDate).getTime()}`
    : `${raw.id}-${new Date(startUtcIso).getTime()}`;

  return {
    id: `dcal-${occurrenceKey}`,
    calendarId: 'cal-device-primary',
    externalId: raw.id,
    source: 'device_calendar',
    title,
    description: notes || undefined,
    startTime: startUtcIso,
    endTime: endUtcIso,
    isAllDay: Boolean(raw.allDay),
    isLocked: true,
    category,
    color: ACTIVITY_COLORS[category]?.dark || '#367E87',
    location: raw.location || undefined,
    metadata: raw.recurrenceRule ? { recurrenceRule: raw.recurrenceRule } : undefined,
  };
}
