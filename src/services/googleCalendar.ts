import { CalendarEvent } from '../types/calendar';
import { CadenceActivity, ACTIVITY_COLORS } from '../theme/colors';
import {
  supabase,
  getAuthenticatedSupabaseUser,
  getGoogleProviderTokens,
  saveGoogleProviderTokens,
  clearGoogleProviderTokens,
} from '../api/supabaseClient';
import { useCalendarStore } from '../store/useCalendarStore';
import {
  getDeviceTimezone,
  getLocalDateString,
  getLocalDayUtcBounds,
  shiftDateString,
} from '../utils/timezone';

export type GoogleCalendarSyncStatus =
  | 'connected'
  | 'disconnected'
  | 'expired'
  | 'error';

export interface GoogleCalendarSyncResult {
  events: CalendarEvent[];
  status: GoogleCalendarSyncStatus;
  error?: string;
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

function mapGoogleItemsToCalendarEvents(items: any[], dateStr: string): CalendarEvent[] {
  return (items || []).map((item: any) => {
    const summary = item.summary || 'Calendar Event';
    const description = item.description || '';
    const category = classifyEventCategory(summary, description);
    const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);
    let inclusiveEndDate = item.start?.date || dateStr;
    if (isAllDay && item.end?.date && item.end.date > item.start.date) {
      // Google Calendar end.date is exclusive (e.g. Nov 25 all-day has end.date = Nov 26)
      inclusiveEndDate = shiftDateString(item.end.date, -1);
    }
    const startTime = isAllDay
      ? `${item.start.date}T00:00:00`
      : item.start?.dateTime || `${dateStr}T09:00:00`;
    const endTime = isAllDay
      ? `${inclusiveEndDate}T23:59:59`
      : item.end?.dateTime || `${dateStr}T10:00:00`;

    return {
      id: `gcal-${item.id}`,
      calendarId: 'cal-google-primary',
      externalId: item.id,
      source: 'google_calendar' as const,
      title: summary,
      description,
      startTime,
      endTime,
      isAllDay,
      category,
      isLocked: true,
      color: ACTIVITY_COLORS[category]?.dark || '#367E87',
      location: item.location,
    };
  });
}

export const googleCalendarService = {
  /**
   * Fetch events from Google Calendar REST API v3 using local timezone day bounds & pagination.
   */
  async fetchRemoteEvents(
    providerToken: string,
    targetDate?: string,
    timeZone: string = getDeviceTimezone()
  ): Promise<CalendarEvent[]> {
    const dateStr = targetDate || getLocalDateString(new Date(), timeZone);
    const { startUtcIso, endUtcIso } = getLocalDayUtcBounds(dateStr, timeZone);

    const allItems: any[] = [];
    let pageToken: string | undefined;

    for (let page = 0; page < 5; page++) {
      const url =
        `https://www.googleapis.com/calendar/v3/calendars/primary/events` +
        `?timeMin=${encodeURIComponent(startUtcIso)}` +
        `&timeMax=${encodeURIComponent(endUtcIso)}` +
        `&singleEvents=true&orderBy=startTime&maxResults=250` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${providerToken}`,
          Accept: 'application/json',
        },
      });

      if (response.status === 401) {
        const err = new Error('GOOGLE_TOKEN_EXPIRED');
        (err as any).status = 401;
        throw err;
      }

      if (response.status === 403) {
        const err = new Error('GOOGLE_ACCESS_REVOKED');
        (err as any).status = 403;
        throw err;
      }

      if (!response.ok) {
        throw new Error(`Google Calendar API error ${response.status}: ${await response.text()}`);
      }

      const data = await response.json();
      if (Array.isArray(data.items)) {
        allItems.push(...data.items);
      }
      if (!data.nextPageToken) {
        break;
      }
      pageToken = data.nextPageToken;
    }

    return mapGoogleItemsToCalendarEvents(allItems, dateStr);
  },

  /**
   * Sync Google Calendar events cleanly:
   * - Uses SecureStore tokens (or server refresh via Edge Function when expired)
   * - Never overwrites real calendars with fake placeholder events on auth expiry or empty day
   */
  async syncCalendarEvents(
    explicitProviderToken?: string,
    userId?: string,
    targetDate?: string
  ): Promise<GoogleCalendarSyncResult> {
    const timeZone = getDeviceTimezone();
    const dateStr = targetDate || getLocalDateString(new Date(), timeZone);
    const realUser = await getAuthenticatedSupabaseUser();

    if (!realUser) {
      return {
        events: [],
        status: 'disconnected',
        error: 'Sign in with Google to sync your Google Calendar events.',
      };
    }

    const storedTokens = await getGoogleProviderTokens();
    const activeToken = explicitProviderToken?.trim() || storedTokens.providerToken || '';
    const refreshToken = storedTokens.providerRefreshToken || undefined;

    if (!activeToken && !refreshToken) {
      return {
        events: [],
        status: 'disconnected',
        error: 'Google Calendar is not authorized yet. Sign in with Google to grant calendar access.',
      };
    }

    let events: CalendarEvent[] = [];
    let resolvedStatus: GoogleCalendarSyncStatus = 'connected';
    let errorMsg: string | undefined;

    const isStoredTokenStale =
      !explicitProviderToken &&
      Boolean(refreshToken) &&
      (!storedTokens.expiresAtMs || Date.now() >= storedTokens.expiresAtMs - 60_000);

    // 1. Try direct fetch ONLY if token is fresh; otherwise jump straight to server refresh
    if (activeToken && !isStoredTokenStale) {
      try {
        events = await this.fetchRemoteEvents(activeToken, dateStr, timeZone);
      } catch (err: any) {
        if (err?.status === 401 || err?.message === 'GOOGLE_TOKEN_EXPIRED') {
          resolvedStatus = 'expired';
        } else if (err?.status === 403) {
          await clearGoogleProviderTokens();
          return {
            events: [],
            status: 'expired',
            error: 'Google Calendar access was revoked. Reconnect Google Calendar in Profile.',
          };
        } else {
          resolvedStatus = 'error';
          errorMsg = err?.message || 'Unable to reach Google Calendar API.';
        }
      }
    } else {
      resolvedStatus = 'expired';
    }

    // 2. If token expired or past 1h lifetime, refresh/fetch via google-calendar-sync Edge Function
    if (resolvedStatus === 'expired') {
      try {
        const { startUtcIso, endUtcIso } = getLocalDayUtcBounds(dateStr, timeZone);
        const { data: fnData, error: fnErr } = await supabase.functions.invoke(
          'google-calendar-sync',
          {
            body: {
              providerToken: activeToken && !isStoredTokenStale ? activeToken : undefined,
              providerRefreshToken: refreshToken,
              timeMin: startUtcIso,
              timeMax: endUtcIso,
            },
          }
        );

        if (!fnErr && fnData?.success) {
          resolvedStatus = 'connected';
          errorMsg = undefined;
          events = mapGoogleItemsToCalendarEvents(fnData.items || [], dateStr);
          if (fnData.refreshedToken) {
            await saveGoogleProviderTokens({
              providerToken: fnData.refreshedToken,
              expiresInSeconds: fnData.refreshedExpiresIn || 3500,
            });
          }
        } else if (fnData?.needsReconnect) {
          resolvedStatus = 'expired';
          if (fnData.code === 'REVOKED' || fnData.code === 'TOKEN_EXPIRED') {
            await clearGoogleProviderTokens();
          }
          errorMsg = fnData.error || 'Google session expired. Reconnect via Profile -> Sign In.';
        } else {
          resolvedStatus = 'expired';
          errorMsg = 'Google Calendar authorization expired. Reconnect with Google in Profile.';
        }
      } catch {
        resolvedStatus = 'expired';
        errorMsg = 'Google Calendar authorization expired. Reconnect with Google in Profile.';
      }
    }

    if (resolvedStatus !== 'connected') {
      return { events: [], status: resolvedStatus, error: errorMsg };
    }

    // Hydrate local calendar store cleanly
    const calendarStore = useCalendarStore.getState();
    for (const ev of events) {
      calendarStore.addEvent(ev);
    }

    // Persist synced events for real user
    const targetUserId = userId && userId !== 'guest-user-12345' ? userId : realUser.id;
    if (events.length > 0 && targetUserId) {
      try {
        const rows = events.map((ev) => ({
          id: ev.id,
          user_id: targetUserId,
          calendar_id: ev.calendarId || 'cal-google-primary',
          external_id: ev.externalId || ev.id,
          source: 'google_calendar',
          title: ev.title,
          description: ev.description || '',
          start_time: ev.startTime,
          end_time: ev.endTime,
          is_all_day: Boolean(ev.isAllDay),
          category: ev.category || classifyEventCategory(ev.title, ev.description),
          color: ev.color,
          location: ev.location || null,
          is_locked: true,
        }));

        await supabase.from('calendar_events').upsert(rows, { onConflict: 'id' });
      } catch (err) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('[GoogleCalendar] Supabase upsert warning:', err);
        }
      }
    }

    return { events, status: 'connected' };
  },
};
