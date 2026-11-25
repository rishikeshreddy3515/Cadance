import { Linking, Platform } from 'react-native';
import * as Calendar from 'expo-calendar';
import { storage, STORAGE_KEYS } from '../utils/storage';
import { getAuthenticatedSupabaseUser, supabase } from '../api/supabaseClient';
import {
  buildDeviceEventPayloadForTask,
  classifyEventCategory,
  DeviceCalendarCandidate,
  mapDeviceEventToCalendarEvent,
  selectPreferredDeviceCalendar,
} from '../utils/deviceCalendarMapper';
import { CalendarEvent } from '../types/calendar';
import { Task } from '../types/task';
import {
  getDeviceTimezone,
  getLocalDateString,
  getLocalDayUtcBounds,
  shiftDateString,
} from '../utils/timezone';

export { classifyEventCategory };

export type DeviceCalendarSyncStatus =
  | 'connected'
  | 'disconnected'
  | 'denied'
  | 'blocked'
  | 'no_calendar'
  | 'unavailable'
  | 'error';

export interface DeviceCalendarPermissionInfo {
  granted: boolean;
  canAskAgain: boolean;
  status: 'granted' | 'denied' | 'blocked' | 'undetermined' | 'unavailable';
  message: string;
}

export interface DeviceCalendarSyncResult {
  events: CalendarEvent[];
  status: DeviceCalendarSyncStatus;
  selectedCalendar?: DeviceCalendarCandidate | null;
  availableCalendars?: DeviceCalendarCandidate[];
  error?: string;
}

function toCandidate(cal: Calendar.ExpoCalendar): DeviceCalendarCandidate {
  return {
    id: cal.id,
    title: cal.title,
    source: cal.source
      ? {
          name: cal.source.name,
          type: cal.source.type,
          isLocalAccount: cal.source.isLocalAccount,
        }
      : undefined,
    ownerAccount: cal.ownerAccount,
    allowsModifications: cal.allowsModifications,
    isPrimary: cal.isPrimary,
    accessLevel: cal.accessLevel,
    color: cal.color,
  };
}

export const deviceCalendarService = {
  isSupportedRuntime(): boolean {
    return Platform.OS === 'android' || Platform.OS === 'ios';
  },

  async getPermissionState(): Promise<DeviceCalendarPermissionInfo> {
    if (!this.isSupportedRuntime()) {
      return {
        granted: false,
        canAskAgain: false,
        status: 'unavailable',
        message: 'On-device calendar sync runs on Android/iOS builds.',
      };
    }

    try {
      const perm = await Calendar.getCalendarPermissions();
      if (perm.granted || perm.status === 'granted') {
        return {
          granted: true,
          canAskAgain: true,
          status: 'granted',
          message: 'Calendar access granted.',
        };
      }
      if (perm.status === 'denied' && perm.canAskAgain === false) {
        return {
          granted: false,
          canAskAgain: false,
          status: 'blocked',
          message:
            'Calendar permission was permanently denied. Enable Calendar access in Android Settings.',
        };
      }
      return {
        granted: false,
        canAskAgain: perm.canAskAgain ?? true,
        status: perm.status === 'denied' ? 'denied' : 'undetermined',
        message:
          'Grant calendar access so Cadence can block off meetings and optionally sync your scheduled tasks.',
      };
    } catch {
      return {
        granted: false,
        canAskAgain: false,
        status: 'unavailable',
        message: 'Calendar module unavailable in this runtime (requires a development build).',
      };
    }
  },

  async requestPermission(): Promise<DeviceCalendarPermissionInfo> {
    if (!this.isSupportedRuntime()) {
      return this.getPermissionState();
    }
    try {
      const perm = await Calendar.requestCalendarPermissions();
      if (perm.granted || perm.status === 'granted') {
        return {
          granted: true,
          canAskAgain: true,
          status: 'granted',
          message: 'Calendar access granted.',
        };
      }
      if (perm.canAskAgain === false) {
        return {
          granted: false,
          canAskAgain: false,
          status: 'blocked',
          message:
            'Calendar access blocked ("Don\'t ask again"). Tap Open Settings to grant permission.',
        };
      }
      return {
        granted: false,
        canAskAgain: true,
        status: 'denied',
        message: 'Calendar permission denied. External meetings will not block your timeline.',
      };
    } catch {
      return {
        granted: false,
        canAskAgain: false,
        status: 'unavailable',
        message: 'Calendar module unavailable in this runtime (requires a development build).',
      };
    }
  },

  async openSystemSettings(): Promise<void> {
    try {
      await Linking.openSettings();
    } catch {
      // ignore on unsupported environments
    }
  },

  async getSelectedCalendarId(): Promise<string | null> {
    return storage.get<string>(STORAGE_KEYS.selectedDeviceCalendarIdAtom);
  },

  async setSelectedCalendarId(calendarId: string | null): Promise<void> {
    if (!calendarId) {
      await storage.remove(STORAGE_KEYS.selectedDeviceCalendarIdAtom);
      return;
    }
    await storage.set(STORAGE_KEYS.selectedDeviceCalendarIdAtom, calendarId);
  },

  async isWriteTasksEnabled(): Promise<boolean> {
    const val = await storage.get<boolean>(STORAGE_KEYS.writeTasksToCalendarAtom);
    return Boolean(val);
  },

  async setWriteTasksEnabled(enabled: boolean): Promise<void> {
    await storage.set(STORAGE_KEYS.writeTasksToCalendarAtom, Boolean(enabled));
  },

  async listDeviceCalendars(): Promise<{
    calendars: DeviceCalendarCandidate[];
    preferred: DeviceCalendarCandidate | null;
  }> {
    const perm = await this.getPermissionState();
    if (!perm.granted) {
      return { calendars: [], preferred: null };
    }

    const rawCals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    const candidates = rawCals.map(toCandidate);
    const savedId = await this.getSelectedCalendarId();
    const preferred = selectPreferredDeviceCalendar(candidates, savedId);
    return { calendars: candidates, preferred };
  },

  async syncVisibleWindow(params?: {
    targetDate?: string;
    userId?: string;
  }): Promise<DeviceCalendarSyncResult> {
    const perm = await this.getPermissionState();
    if (perm.status === 'unavailable') {
      return { events: [], status: 'unavailable', error: perm.message };
    }
    if (perm.status === 'blocked') {
      return { events: [], status: 'blocked', error: perm.message };
    }
    if (!perm.granted) {
      return {
        events: [],
        status: perm.status === 'denied' ? 'denied' : 'disconnected',
        error: perm.message,
      };
    }

    try {
      const { calendars, preferred } = await this.listDeviceCalendars();
      if (calendars.length === 0 || !preferred) {
        return {
          events: [],
          status: 'no_calendar',
          availableCalendars: calendars,
          selectedCalendar: null,
          error: 'No writable calendar account found on this device.',
        };
      }

      const timeZone = getDeviceTimezone();
      const anchorDate = params?.targetDate || getLocalDateString(new Date(), timeZone);
      const startDateStr = shiftDateString(anchorDate, -1);
      const endDateStr = shiftDateString(anchorDate, 7);
      const { startUtcIso } = getLocalDayUtcBounds(startDateStr, timeZone);
      const { endUtcIso } = getLocalDayUtcBounds(endDateStr, timeZone);

      const readableIds = calendars.map((c) => c.id);
      const rawEvents = await Calendar.listEvents(
        readableIds,
        new Date(startUtcIso),
        new Date(endUtcIso)
      );

      const events: CalendarEvent[] = [];
      for (const raw of rawEvents) {
        const mapped = mapDeviceEventToCalendarEvent(raw, timeZone);
        if (mapped) {
          events.push(mapped);
        }
      }

      // Persist read events for signed-in user (never in guest mode)
      const realUser = await getAuthenticatedSupabaseUser();
      const targetUserId =
        params?.userId && params.userId !== 'guest-user-12345' ? params.userId : realUser?.id;

      if (realUser && targetUserId && events.length > 0) {
        try {
          const rows = events.map((ev) => ({
            id: ev.id,
            user_id: targetUserId,
            calendar_id: ev.calendarId || 'cal-device-primary',
            external_id: ev.externalId || ev.id,
            source: 'device_calendar',
            title: ev.title,
            description: ev.description || '',
            start_time: ev.startTime,
            end_time: ev.endTime,
            is_all_day: Boolean(ev.isAllDay),
            category: ev.category || 'deep_work',
            color: ev.color,
            location: ev.location || null,
            is_locked: true,
          }));
          await supabase.from('calendar_events').upsert(rows, { onConflict: 'id' });
        } catch {
          // Local view remains populated even if remote DB persistence is offline
        }
      }

      return {
        events,
        status: 'connected',
        selectedCalendar: preferred,
        availableCalendars: calendars,
      };
    } catch (err: any) {
      return {
        events: [],
        status: 'error',
        error: err?.message || 'Unable to read on-device calendar events.',
      };
    }
  },

  /**
   * Two-way write helper: creates, updates, or removes a device calendar event for a Cadence task
   * ONLY when user has opted in ("Add my Cadence tasks to my calendar").
   * Returns updated `calendarEventId` (null if cleared/deleted or disabled).
   */
  async upsertTaskEvent(task: Task): Promise<{
    calendarEventId: string | null;
    changed: boolean;
  }> {
    const enabled = await this.isWriteTasksEnabled();
    if (!enabled) {
      return { calendarEventId: task.calendarEventId ?? null, changed: false };
    }

    const perm = await this.getPermissionState();
    if (!perm.granted) {
      return { calendarEventId: task.calendarEventId ?? null, changed: false };
    }

    const timeZone = getDeviceTimezone();
    const payload = buildDeviceEventPayloadForTask(task, timeZone);

    // If task was unscheduled, remove existing device calendar event if one exists
    if (!payload) {
      if (task.calendarEventId) {
        await this.deleteEventById(task.calendarEventId);
        return { calendarEventId: null, changed: true };
      }
      return { calendarEventId: null, changed: false };
    }

    // Update existing device event if still present; clear & recreate if externally deleted
    if (task.calendarEventId) {
      try {
        const existing = await Calendar.ExpoCalendarEvent.get(task.calendarEventId);
        await existing.update(payload);
        return { calendarEventId: task.calendarEventId, changed: false };
      } catch {
        // Missing / deleted externally in OS calendar app -> recreate below
      }
    }

    try {
      const { preferred } = await this.listDeviceCalendars();
      if (!preferred) {
        return { calendarEventId: null, changed: Boolean(task.calendarEventId) };
      }
      const cal = await Calendar.ExpoCalendar.get(preferred.id);
      const created = await cal.createEvent(payload);
      return {
        calendarEventId: created.id,
        changed: created.id !== task.calendarEventId,
      };
    } catch {
      return { calendarEventId: task.calendarEventId ?? null, changed: false };
    }
  },

  async deleteEventById(calendarEventId?: string | null): Promise<void> {
    if (!calendarEventId) return;
    const perm = await this.getPermissionState();
    if (!perm.granted) return;

    try {
      const ev = await Calendar.ExpoCalendarEvent.get(calendarEventId);
      await ev.delete();
    } catch {
      // Already deleted in native Calendar app; ignore cleanly
    }
  },
};
