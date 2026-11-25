import { create } from 'zustand';
import { CalendarEvent } from '../types/calendar';
import { STORAGE_KEYS, persistAtomEffect, storage } from '../utils/storage';
import { supabase, isSupabaseConfigured, getAuthenticatedSupabaseUser } from '../api/supabaseClient';
import {
  TimetableClassDraft,
  TimetableClassException,
  TimetableClassSeries,
  expandTimetableClassesForWindow,
  validateTimetableDraft,
} from '../utils/timetableParser';
import { getDeviceTimezone } from '../utils/timezone';

export interface SaveTimetableOptions {
  semesterStart: string; // YYYY-MM-DD
  semesterEnd: string;   // YYYY-MM-DD
  timeZone?: string;
  replaceExisting?: boolean;
}

export interface TimetableState {
  classes: TimetableClassSeries[];
  isHydrated: boolean;
  isLoading: boolean;
  error: string | null;

  hydrate: () => Promise<void>;
  fetchClasses: () => Promise<void>;
  saveDraftSeries: (drafts: TimetableClassDraft[], options: SaveTimetableOptions) => Promise<void>;
  skipOccurrenceDate: (classId: string, occurrenceDate: string) => Promise<void>;
  editSingleOccurrence: (
    classId: string,
    occurrenceDate: string,
    patch: TimetableClassException
  ) => Promise<void>;
  editClassSeries: (
    classId: string,
    patch: Partial<
      Pick<
        TimetableClassSeries,
        'title' | 'dayOfWeek' | 'startTime' | 'endTime' | 'location' | 'instructor' | 'semesterStart' | 'semesterEnd' | 'timeZone' | 'color'
      >
    >
  ) => Promise<void>;
  deleteClass: (classId: string) => Promise<void>;
  deleteSeries: (seriesId: string) => Promise<void>;
  getExpandedEventsForWindow: (startDateStr: string, endDateStr: string) => CalendarEvent[];
}

const timetablePersistence = persistAtomEffect<TimetableClassSeries[]>(
  STORAGE_KEYS.timetableClassesAtom,
  { defaultValue: [] }
);

function mapDbRowToTimetableSeries(row: any): TimetableClassSeries {
  return {
    id: String(row.id),
    userId: row.user_id || undefined,
    seriesId: String(row.series_id || row.id),
    title: String(row.title || 'Class'),
    dayOfWeek: Number(row.day_of_week ?? 1),
    startTime: String(row.start_time || '09:00'),
    endTime: String(row.end_time || '10:00'),
    location: row.location || undefined,
    instructor: row.instructor || undefined,
    semesterStart: String(row.semester_start).slice(0, 10),
    semesterEnd: String(row.semester_end).slice(0, 10),
    timeZone: String(row.time_zone || getDeviceTimezone()),
    skippedDates: Array.isArray(row.skipped_dates) ? row.skipped_dates.map(String) : [],
    exceptions:
      row.exceptions && typeof row.exceptions === 'object' ? row.exceptions : {},
    color: row.color || '#6366F1',
  };
}

function mapTimetableSeriesToDbRow(cls: TimetableClassSeries, userId: string) {
  return {
    id: cls.id,
    user_id: userId,
    series_id: cls.seriesId,
    title: cls.title,
    day_of_week: cls.dayOfWeek,
    start_time: cls.startTime,
    end_time: cls.endTime,
    location: cls.location ?? null,
    instructor: cls.instructor ?? null,
    semester_start: cls.semesterStart,
    semester_end: cls.semesterEnd,
    time_zone: cls.timeZone,
    skipped_dates: cls.skippedDates || [],
    exceptions: cls.exceptions || {},
    color: cls.color || '#6366F1',
  };
}

export const useTimetableStore = create<TimetableState>((set, get) => ({
  classes: [],
  isHydrated: false,
  isLoading: false,
  error: null,

  hydrate: async () => {
    const localClasses = await timetablePersistence.load();
    set({ classes: localClasses || [], isHydrated: true });
    await get().fetchClasses();
  },

  fetchClasses: async () => {
    if (!isSupabaseConfigured()) return;
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) return;

    set({ isLoading: true, error: null });
    try {
      const { data, error } = await supabase
        .from('timetable_classes')
        .select('*')
        .eq('user_id', realUser.id)
        .order('day_of_week', { ascending: true });

      if (error) {
        set({ isLoading: false, error: error.message });
        return;
      }

      const mapped = (data || []).map(mapDbRowToTimetableSeries);
      await timetablePersistence.save(mapped);
      set({ classes: mapped, isLoading: false });
    } catch (err: any) {
      set({ isLoading: false, error: err?.message || 'Failed to sync timetable classes.' });
    }
  },

  saveDraftSeries: async (drafts, options) => {
    const validDrafts = drafts.map(validateTimetableDraft);
    const badDraft = validDrafts.find(
      (d) => Boolean(d.issue) && (d.issue!.includes('End time must be after') || d.issue!.includes('Invalid time'))
    );
    if (badDraft) {
      throw new Error(`${badDraft.title}: ${badDraft.issue}`);
    }

    const tz = options.timeZone || getDeviceTimezone();
    const seriesId = `series-${Date.now()}`;
    const realUser = isSupabaseConfigured() ? await getAuthenticatedSupabaseUser() : null;

    const newEntries: TimetableClassSeries[] = validDrafts.map((draft, idx) => ({
      id: `ttclass-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      userId: realUser?.id,
      seriesId,
      title: draft.title.trim() || 'Class',
      dayOfWeek: draft.dayOfWeek,
      startTime: draft.startTime,
      endTime: draft.endTime,
      location: draft.location?.trim() || undefined,
      instructor: draft.instructor?.trim() || undefined,
      semesterStart: options.semesterStart,
      semesterEnd: options.semesterEnd,
      timeZone: tz,
      skippedDates: [],
      exceptions: {},
      color: '#6366F1',
    }));

    const existing = options.replaceExisting ? [] : get().classes;
    const merged = [...existing, ...newEntries];
    await timetablePersistence.save(merged);
    set({ classes: merged, error: null });

    if (realUser && isSupabaseConfigured()) {
      try {
        if (options.replaceExisting) {
          await supabase.from('timetable_classes').delete().eq('user_id', realUser.id);
        }
        const rows = newEntries.map((entry) => mapTimetableSeriesToDbRow(entry, realUser.id));
        if (rows.length > 0) {
          const { error } = await supabase.from('timetable_classes').upsert(rows);
          if (error) {
            set({ error: error.message });
          }
        }
      } catch (err: any) {
        set({ error: err?.message || 'Saved locally; remote sync pending.' });
      }
    }
  },

  skipOccurrenceDate: async (classId, occurrenceDate) => {
    const prev = get().classes;
    const next = prev.map((cls) => {
      if (cls.id !== classId) return cls;
      const skipped = cls.skippedDates.includes(occurrenceDate)
        ? cls.skippedDates
        : [...cls.skippedDates, occurrenceDate];
      return { ...cls, skippedDates: skipped };
    });

    await timetablePersistence.save(next);
    set({ classes: next });

    const target = next.find((c) => c.id === classId);
    const realUser = isSupabaseConfigured() ? await getAuthenticatedSupabaseUser() : null;
    if (realUser && target) {
      await supabase
        .from('timetable_classes')
        .update({ skipped_dates: target.skippedDates })
        .eq('id', classId)
        .eq('user_id', realUser.id);
    }
  },

  editSingleOccurrence: async (classId, occurrenceDate, patch) => {
    const prev = get().classes;
    const next = prev.map((cls) => {
      if (cls.id !== classId) return cls;
      return {
        ...cls,
        exceptions: {
          ...cls.exceptions,
          [occurrenceDate]: {
            ...(cls.exceptions[occurrenceDate] || {}),
            ...patch,
          },
        },
      };
    });

    await timetablePersistence.save(next);
    set({ classes: next });

    const target = next.find((c) => c.id === classId);
    const realUser = isSupabaseConfigured() ? await getAuthenticatedSupabaseUser() : null;
    if (realUser && target) {
      await supabase
        .from('timetable_classes')
        .update({ exceptions: target.exceptions })
        .eq('id', classId)
        .eq('user_id', realUser.id);
    }
  },

  editClassSeries: async (classId, patch) => {
    const prev = get().classes;
    const next = prev.map((cls) => (cls.id === classId ? { ...cls, ...patch } : cls));

    await timetablePersistence.save(next);
    set({ classes: next });

    const target = next.find((c) => c.id === classId);
    const realUser = isSupabaseConfigured() ? await getAuthenticatedSupabaseUser() : null;
    if (realUser && target) {
      await supabase
        .from('timetable_classes')
        .update(mapTimetableSeriesToDbRow(target, realUser.id))
        .eq('id', classId)
        .eq('user_id', realUser.id);
    }
  },

  deleteClass: async (classId) => {
    const prev = get().classes;
    const next = prev.filter((c) => c.id !== classId);
    await timetablePersistence.save(next);
    set({ classes: next });

    const realUser = isSupabaseConfigured() ? await getAuthenticatedSupabaseUser() : null;
    if (realUser) {
      await supabase
        .from('timetable_classes')
        .delete()
        .eq('id', classId)
        .eq('user_id', realUser.id);
    }
  },

  deleteSeries: async (seriesId) => {
    const prev = get().classes;
    const next = prev.filter((c) => c.seriesId !== seriesId);
    await timetablePersistence.save(next);
    set({ classes: next });

    const realUser = isSupabaseConfigured() ? await getAuthenticatedSupabaseUser() : null;
    if (realUser) {
      await supabase
        .from('timetable_classes')
        .delete()
        .eq('series_id', seriesId)
        .eq('user_id', realUser.id);
    }
  },

  getExpandedEventsForWindow: (startDateStr, endDateStr) => {
    return expandTimetableClassesForWindow(
      get().classes,
      startDateStr,
      endDateStr,
      getDeviceTimezone()
    );
  },
}));

export async function clearLocalTimetableCache() {
  await storage.remove(STORAGE_KEYS.timetableClassesAtom);
  useTimetableStore.setState({ classes: [] });
}
