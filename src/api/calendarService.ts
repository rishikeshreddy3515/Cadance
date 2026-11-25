import { supabase, getAuthenticatedSupabaseUser } from './supabaseClient';
import { storage, STORAGE_KEYS } from '../utils/storage';
import { Calendar, CalendarEvent, FetchEventsParams } from '../types/calendar';
import { getDeviceTimezone, getLocalDayUtcBounds } from '../utils/timezone';
import { normalizeTimestampForDb } from '../utils/taskDbMapper';
import {
  deviceCalendarService,
  type DeviceCalendarSyncStatus,
} from '../services/deviceCalendar';

export const DEFAULT_CALENDARS: Calendar[] = [
  {
    id: 'cal-work',
    name: 'Work & Deep Focus',
    color: '#3B82F6',
    isPrimary: true,
    source: 'local',
    isVisible: true,
  },
  {
    id: 'cal-device-primary',
    name: 'Device & Google Calendar',
    color: '#38BDF8',
    isPrimary: false,
    source: 'google',
    isVisible: true,
  },
  {
    id: 'cal-energy',
    name: 'Circadian & Health Routines',
    color: '#10B981',
    isPrimary: false,
    source: 'local',
    isVisible: true,
  },
  {
    id: 'cal-personal',
    name: 'Personal & Family',
    color: '#F59E0B',
    isPrimary: false,
    source: 'local',
    isVisible: true,
  },
];

export const GUEST_CALENDAR_STORAGE_KEY = 'cadence_guest_calendar_events';

/**
 * Generates sample showcase events strictly for offline/Guest exploration when local store is empty.
 */
export const generateSeedEvents = (dateStr: string): CalendarEvent[] => {
  return [
    {
      id: `seed-event-1-${dateStr}`,
      calendarId: 'cal-energy',
      title: 'Morning Sunlight & Light Movement',
      startTime: `${dateStr}T07:30:00`,
      endTime: `${dateStr}T08:15:00`,
      isAllDay: false,
      color: '#10B981',
      description: 'Anchor circadian rhythm with outdoor light exposure',
      location: 'Outdoors',
      recurrenceRule: { frequency: 'DAILY' },
    },
    {
      id: `seed-event-2-${dateStr}`,
      calendarId: 'cal-work',
      title: 'Deep Work Block (Sample)',
      startTime: `${dateStr}T09:00:00`,
      endTime: `${dateStr}T10:30:00`,
      isAllDay: false,
      color: '#3B82F6',
      description: 'High cognitive demand block during morning energy peak',
    },
    {
      id: `seed-event-6-${dateStr}`,
      calendarId: 'cal-energy',
      title: 'Evening Wind-down',
      startTime: `${dateStr}T21:30:00`,
      endTime: `${dateStr}T22:30:00`,
      isAllDay: false,
      color: '#8B5CF6',
      description: 'Melatonin onset protection window',
      recurrenceRule: { frequency: 'DAILY' },
    },
  ];
};

function mapDbEvent(item: any): CalendarEvent {
  return {
    id: item.id,
    calendarId: item.calendar_id || 'cal-work',
    userId: item.user_id,
    externalId: item.external_id || undefined,
    source: item.source || 'internal',
    title: item.title,
    description: item.description,
    startTime: item.start_time,
    endTime: item.end_time,
    isAllDay: Boolean(item.is_all_day),
    category: item.category,
    isLocked: Boolean(item.is_locked),
    color: item.color,
    location: item.location,
    recurrenceRule: item.recurrence_rule,
    recurrenceId: item.recurrence_id,
    metadata: item.metadata,
  };
}

/**
 * Calendar Operations Service: strictly scopes Supabase reads/writes to authenticated users.
 */
export const calendarService = {
  async fetchEvents(params: FetchEventsParams): Promise<CalendarEvent[]> {
    const { startDate, endDate, calendarIds } = params;
    const realUser = await getAuthenticatedSupabaseUser();

    if (!realUser) {
      const localEvents = await storage.get<CalendarEvent[]>(GUEST_CALENDAR_STORAGE_KEY);
      if (localEvents && localEvents.length > 0) {
        return localEvents.filter((e) => !e.isAllDay);
      }
      return generateSeedEvents(startDate);
    }

    try {
      const timeZone = getDeviceTimezone();
      const { startUtcIso } = getLocalDayUtcBounds(startDate, timeZone);
      const { endUtcIso } = getLocalDayUtcBounds(endDate, timeZone);

      let query = supabase
        .from('calendar_events')
        .select('*')
        .eq('user_id', realUser.id)
        .eq('is_all_day', false)
        .gte('end_time', startUtcIso)
        .lte('start_time', endUtcIso);

      if (calendarIds && calendarIds.length > 0) {
        query = query.in('calendar_id', calendarIds);
      }

      const { data, error } = await query;
      if (error || !data) {
        return [];
      }

      return data.map(mapDbEvent);
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[calendarService] Fetch error:', err);
      }
      return [];
    }
  },

  async fetchAllDayEvents(params: FetchEventsParams): Promise<CalendarEvent[]> {
    const { startDate, endDate, calendarIds } = params;
    const realUser = await getAuthenticatedSupabaseUser();

    if (!realUser) {
      const localEvents = await storage.get<CalendarEvent[]>(GUEST_CALENDAR_STORAGE_KEY);
      return (localEvents || []).filter((e) => e.isAllDay);
    }

    try {
      const timeZone = getDeviceTimezone();
      const { startUtcIso } = getLocalDayUtcBounds(startDate, timeZone);
      const { endUtcIso } = getLocalDayUtcBounds(endDate, timeZone);

      let query = supabase
        .from('calendar_events')
        .select('*')
        .eq('user_id', realUser.id)
        .eq('is_all_day', true)
        .gte('end_time', startUtcIso)
        .lte('start_time', endUtcIso);

      if (calendarIds && calendarIds.length > 0) {
        query = query.in('calendar_id', calendarIds);
      }

      const { data, error } = await query;
      if (error || !data) {
        return [];
      }
      return data.map(mapDbEvent);
    } catch {
      return [];
    }
  },

  async saveLocalEvent(event: CalendarEvent): Promise<void> {
    const existing = (await storage.get<CalendarEvent[]>(GUEST_CALENDAR_STORAGE_KEY)) || [];
    const filtered = existing.filter((e) => e.id !== event.id);
    filtered.push(event);
    await storage.set(GUEST_CALENDAR_STORAGE_KEY, filtered);
  },

  async upsertEvent(event: CalendarEvent): Promise<boolean> {
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      await this.saveLocalEvent(event);
      return true;
    }

    try {
      const timeZone = getDeviceTimezone();
      const startIso = normalizeTimestampForDb(event.startTime, timeZone) || event.startTime;
      const endIso = normalizeTimestampForDb(event.endTime, timeZone) || event.endTime;

      const { error } = await supabase.from('calendar_events').upsert(
        {
          id: event.id,
          user_id: realUser.id,
          calendar_id: event.calendarId || 'cal-work',
          source: event.source || 'internal',
          title: event.title,
          description: event.description || null,
          start_time: startIso,
          end_time: endIso,
          is_all_day: Boolean(event.isAllDay),
          category: event.category || 'deep_work',
          color: event.color || '#3B82F6',
          location: event.location || null,
        },
        { onConflict: 'id' }
      );
      return !error;
    } catch {
      return false;
    }
  },

  async deleteEvent(eventId: string): Promise<boolean> {
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      const existing = (await storage.get<CalendarEvent[]>(GUEST_CALENDAR_STORAGE_KEY)) || [];
      await storage.set(
        GUEST_CALENDAR_STORAGE_KEY,
        existing.filter((e) => e.id !== eventId)
      );
      return true;
    }

    try {
      const { error } = await supabase
        .from('calendar_events')
        .delete()
        .eq('id', eventId)
        .eq('user_id', realUser.id);
      return !error;
    } catch {
      return false;
    }
  },

  async syncGoogleCalendar(): Promise<{
    timestamp: number;
    success: boolean;
    status: DeviceCalendarSyncStatus;
    error?: string;
    eventsCount: number;
    events: CalendarEvent[];
  }> {
    const syncTimestamp = Date.now();
    const res = await deviceCalendarService.syncVisibleWindow();
    const success = res.status === 'connected';
    if (success) {
      await storage.set(STORAGE_KEYS.lastSyncTimestamp_calendar, syncTimestamp);
    }
    return {
      timestamp: syncTimestamp,
      success,
      status: res.status,
      error: res.error,
      eventsCount: res.events.length,
      events: res.events,
    };
  },

  async updateEventTiming(
    eventId: string,
    newStartTime: string,
    newEndTime: string
  ): Promise<boolean> {
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      const existing = (await storage.get<CalendarEvent[]>(GUEST_CALENDAR_STORAGE_KEY)) || [];
      const updated = existing.map((ev) =>
        ev.id === eventId ? { ...ev, startTime: newStartTime, endTime: newEndTime } : ev
      );
      await storage.set(GUEST_CALENDAR_STORAGE_KEY, updated);
      return true;
    }

    try {
      const timeZone = getDeviceTimezone();
      const startIso = normalizeTimestampForDb(newStartTime, timeZone) || newStartTime;
      const endIso = normalizeTimestampForDb(newEndTime, timeZone) || newEndTime;

      const { error } = await supabase
        .from('calendar_events')
        .update({
          start_time: startIso,
          end_time: endIso,
          updated_at: new Date().toISOString(),
        })
        .eq('id', eventId)
        .eq('user_id', realUser.id);

      return !error;
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[calendarService] Failed updating event timing:', err);
      }
      return false;
    }
  },
};
