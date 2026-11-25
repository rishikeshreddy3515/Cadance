import { create } from 'zustand';
import { STORAGE_KEYS, persistAtomEffect } from '../utils/storage';
import { Calendar, CalendarEvent } from '../types/calendar';
import { calendarService, DEFAULT_CALENDARS } from '../api/calendarService';
import {
  getDeviceTimezone,
  getLocalDateString,
  utcIsoToLocalParts,
} from '../utils/timezone';
import type { DeviceCalendarSyncStatus } from '../services/deviceCalendar';
import { useTimetableStore } from './useTimetableStore';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';

export const getTodayDateString = (): string => {
  return getLocalDateString(new Date(), getDeviceTimezone());
};

const DEFAULT_VISIBLE_CALENDARS = [
  'cal-work',
  'cal-device-primary',
  'cal-google-primary',
  'cal-energy',
  'cal-personal',
];

export interface CalendarState {
  visibleCalendarIdsAtom: string[];
  selectedDateAtom: string; // YYYY-MM-DD
  todayAtom: string;        // YYYY-MM-DD

  calendars: Calendar[];
  events: CalendarEvent[];
  allDayEvents: CalendarEvent[];
  lastSyncTimestamp: number | null;
  lastSyncStatus: DeviceCalendarSyncStatus | null;
  lastSyncError: string | null;
  isLoading: boolean;
  isHydrated: boolean;

  zoomScale: number;

  hydrate: () => Promise<void>;
  setSelectedDate: (date: string) => void;
  setZoomScale: (scale: number) => void;
  toggleCalendarVisibility: (calendarId: string) => Promise<void>;
  fetchCalendarData: (date?: string) => Promise<void>;
  addEvent: (event: CalendarEvent) => void;
  removeEvent: (eventId: string) => Promise<void>;
  rescheduleEvent: (eventId: string, newStartTime: string, newEndTime: string) => Promise<void>;
  syncGoogleCalendar: () => Promise<void>;

  getDayViewEvents: () => CalendarEvent[];
  getAllDayEventsForDay: () => CalendarEvent[];
}

const visibleCalendarsPersistence = persistAtomEffect<string[]>(
  STORAGE_KEYS.visibleCalendarIdsAtom,
  { defaultValue: DEFAULT_VISIBLE_CALENDARS }
);

const selectedDatePersistence = persistAtomEffect<string>(
  STORAGE_KEYS.selectedDateAtom,
  { defaultValue: getTodayDateString() }
);

/**
 * Timezone-aware recurrence expansion for the target local date `targetDate`.
 */
export const recurrenceSelector = (
  events: CalendarEvent[],
  targetDate: string,
  timeZone: string = getDeviceTimezone()
): CalendarEvent[] => {
  const result: CalendarEvent[] = [];
  const [ty, tm, td] = targetDate.split('-').map(Number);
  const targetDayOfWeek = new Date(Date.UTC(ty || 2026, (tm || 1) - 1, td || 1)).getUTCDay();

  for (const event of events) {
    const startParts = utcIsoToLocalParts(event.startTime, timeZone);
    const endParts = utcIsoToLocalParts(event.endTime, timeZone);

    const eventStartDate = startParts?.dateStr || event.startTime.split('T')[0];
    const eventStartTimeOnly = startParts ? `${startParts.hhmm}:00` : '09:00:00';
    const eventEndTimeOnly = endParts ? `${endParts.hhmm}:00` : '10:00:00';

    if (eventStartDate === targetDate) {
      result.push({
        ...event,
        startTime: `${eventStartDate}T${eventStartTimeOnly}`,
        endTime: `${endParts?.dateStr || eventStartDate}T${eventEndTimeOnly}`,
      });
      continue;
    }

    if (event.recurrenceRule) {
      const { frequency, endDate, daysOfWeek } = event.recurrenceRule;

      if (endDate && targetDate > endDate) continue;
      if (targetDate < eventStartDate) continue;

      let matches = false;
      if (frequency === 'DAILY') {
        matches = true;
      } else if (frequency === 'WEEKDAYS') {
        matches = targetDayOfWeek >= 1 && targetDayOfWeek <= 5;
      } else if (frequency === 'WEEKLY') {
        if (daysOfWeek && daysOfWeek.length > 0) {
          matches = daysOfWeek.includes(targetDayOfWeek);
        } else {
          const [oy, om, od] = eventStartDate.split('-').map(Number);
          const originDow = new Date(Date.UTC(oy || 2026, (om || 1) - 1, od || 1)).getUTCDay();
          matches = originDow === targetDayOfWeek;
        }
      } else if (frequency === 'MONTHLY') {
        const originDom = parseInt(eventStartDate.split('-')[2], 10);
        const targetDom = parseInt(targetDate.split('-')[2], 10);
        matches = originDom === targetDom;
      }

      if (matches) {
        result.push({
          ...event,
          id: `${event.id}-rec-${targetDate}`,
          recurrenceId: event.id,
          startTime: `${targetDate}T${eventStartTimeOnly}`,
          endTime: `${targetDate}T${eventEndTimeOnly}`,
        });
      }
    }
  }

  return result;
};

export const dayViewSelector = (
  events: CalendarEvent[],
  selectedDate: string,
  visibleCalendarIds: string[],
  timeZone: string = getDeviceTimezone()
): CalendarEvent[] => {
  const expanded = recurrenceSelector(events, selectedDate, timeZone);

  const filtered = expanded.filter(
    (ev) => !ev.isAllDay && Boolean(ev.calendarId && visibleCalendarIds.includes(ev.calendarId))
  );

  return filtered.sort((a, b) => a.startTime.localeCompare(b.startTime));
};

export const useCalendarStore = create<CalendarState>((set, get) => ({
  visibleCalendarIdsAtom: DEFAULT_VISIBLE_CALENDARS,
  selectedDateAtom: getTodayDateString(),
  todayAtom: getTodayDateString(),

  calendars: DEFAULT_CALENDARS,
  events: [],
  allDayEvents: [],
  lastSyncTimestamp: null,
  lastSyncStatus: null,
  lastSyncError: null,
  isLoading: false,
  isHydrated: false,
  zoomScale: 1.0,

  hydrate: async () => {
    try {
      const [savedCalendarIds, savedSelectedDate] = await Promise.all([
        visibleCalendarsPersistence.load(),
        selectedDatePersistence.load(),
      ]);

      // Ensure cal-google-primary is automatically added for upgraded installs
      let initialCalendarIds =
        savedCalendarIds && savedCalendarIds.length > 0
          ? savedCalendarIds
          : DEFAULT_VISIBLE_CALENDARS;

      if (!initialCalendarIds.includes('cal-google-primary') && initialCalendarIds.length <= 3) {
        initialCalendarIds = [...initialCalendarIds, 'cal-google-primary'];
      }

      // Reset stale selectedDate to today if it came from a previous day
      const today = getTodayDateString();
      const initialSelectedDate = savedSelectedDate || today;

      set({
        visibleCalendarIdsAtom: initialCalendarIds,
        selectedDateAtom: initialSelectedDate,
        todayAtom: today,
        isHydrated: true,
      });

      await get().fetchCalendarData(initialSelectedDate);
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[useCalendarStore] Hydration warning:', err);
      }
      set({ isHydrated: true });
    }
  },

  setSelectedDate: (date: string) => {
    set({ selectedDateAtom: date });
    selectedDatePersistence.save(date);
    get().fetchCalendarData(date);
  },

  setZoomScale: (scale: number) => {
    const clamped = Math.max(0.7, Math.min(2.5, scale));
    set({ zoomScale: clamped });
  },

  toggleCalendarVisibility: async (calendarId: string) => {
    const current = get().visibleCalendarIdsAtom;
    let updated: string[];

    if (current.includes(calendarId)) {
      if (current.length === 1) return;
      updated = current.filter((id) => id !== calendarId);
    } else {
      updated = [...current, calendarId];
    }

    set({ visibleCalendarIdsAtom: updated });
    await visibleCalendarsPersistence.save(updated);
  },

  fetchCalendarData: async (dateStr?: string) => {
    const date = dateStr || get().selectedDateAtom;
    set({ isLoading: true });

    try {
      const [events, allDay] = await Promise.all([
        calendarService.fetchEvents({
          startDate: date,
          endDate: date,
          calendarIds: get().visibleCalendarIdsAtom,
        }),
        calendarService.fetchAllDayEvents({
          startDate: date,
          endDate: date,
          calendarIds: get().visibleCalendarIdsAtom,
        }),
      ]);

      set({
        events,
        allDayEvents: allDay,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
    }
  },

  addEvent: (event: CalendarEvent) => {
    const existing = get().events;
    const updated = [...existing.filter((e) => e.id !== event.id), event];
    set({ events: updated });
  },

  removeEvent: async (eventId: string) => {
    const prevEvents = get().events;
    const prevAllDay = get().allDayEvents;
    set((state) => ({
      events: state.events.filter((e) => e.id !== eventId),
      allDayEvents: state.allDayEvents.filter((e) => e.id !== eventId),
      lastSyncError: null,
    }));

    const ok = await calendarService.deleteEvent(eventId);
    if (!ok) {
      set({
        events: prevEvents,
        allDayEvents: prevAllDay,
        lastSyncError: 'Failed to delete calendar event. Restored previous item.',
      });
    }
  },

  rescheduleEvent: async (eventId: string, newStartTime: string, newEndTime: string) => {
    const prevEvents = get().events;
    const updatedEvents = prevEvents.map((ev) => {
      if (ev.id === eventId || ev.recurrenceId === eventId) {
        return {
          ...ev,
          startTime: newStartTime,
          endTime: newEndTime,
        };
      }
      return ev;
    });

    set({ events: updatedEvents, lastSyncError: null });
    const ok = await calendarService.updateEventTiming(eventId, newStartTime, newEndTime);
    if (!ok) {
      set({
        events: prevEvents,
        lastSyncError: 'Could not save event reschedule. Changes reverted.',
      });
    }
  },

  syncGoogleCalendar: async () => {
    set({ isLoading: true, lastSyncError: null });
    try {
      const res = await calendarService.syncGoogleCalendar();
      for (const ev of res.events) {
        get().addEvent(ev);
      }
      set({
        lastSyncTimestamp: res.success ? res.timestamp : get().lastSyncTimestamp,
        lastSyncStatus: res.status,
        lastSyncError: res.error || null,
        isLoading: false,
      });
      await get().fetchCalendarData();
    } catch (err: any) {
      set({
        isLoading: false,
        lastSyncStatus: 'error',
        lastSyncError: err?.message || 'Google Calendar sync failed',
      });
    }
  },

  getDayViewEvents: () => {
    const { events, selectedDateAtom, visibleCalendarIdsAtom } = get();
    const timetableClasses = useTimetableStore.getState().classes;
    const timetableEvents = expandTimetableClassesForWindow(
      timetableClasses,
      selectedDateAtom,
      selectedDateAtom,
      getDeviceTimezone()
    );
    return dayViewSelector([...events, ...timetableEvents], selectedDateAtom, visibleCalendarIdsAtom);
  },

  getAllDayEventsForDay: () => {
    const { allDayEvents, selectedDateAtom, visibleCalendarIdsAtom } = get();
    const tz = getDeviceTimezone();
    return allDayEvents.filter((ev) => {
      const startParts = utcIsoToLocalParts(ev.startTime, tz);
      const startsOnDay = startParts?.dateStr === selectedDateAtom || ev.startTime.startsWith(selectedDateAtom);
      return (
        startsOnDay &&
        Boolean(ev.calendarId && visibleCalendarIdsAtom.includes(ev.calendarId))
      );
    });
  },
}));
