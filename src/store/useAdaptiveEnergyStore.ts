import { Platform } from 'react-native';
import { create } from 'zustand';
import DigitalWellbeingNative from '../../modules/digital-wellbeing';
import { STORAGE_KEYS, persistAtomEffect } from '../utils/storage';
import {
  addBehaviorCounts,
  buildClosedHourSignals,
  deriveTaskBehaviorIncrements,
  ingestHourlySignals,
  negateBehaviorIncrements,
  resetAdaptiveProfile,
  sanitizeAdaptiveProfile,
  splitIntervalIntoLocalHours,
  type AdaptiveEnergyProfile,
  type BehaviorIncrement,
  type HourlyScreenUsage,
  type PendingBehaviorLedger,
  type TaskBehaviorSnapshot,
} from '../engine/adaptiveEnergyEngine';
import {
  buildOccupiedIntervalsForDate,
  intervalsOverlap,
  isHourInWindow,
  normalizeRoutineProfile,
} from '../engine/circadianEngine';
import {
  DEFAULT_DISTRACTION_PACKAGES,
  createDigitalWellbeingProvider,
  getDigitalWellbeingProvider,
  setDigitalWellbeingProvider,
} from '../services/digitalWellbeingProvider';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';
import { getDeviceTimezone, getLocalTimeParts, shiftDateString } from '../utils/timezone';
import { useEnergyStore } from './useEnergyStore';
import { useTimetableStore } from './useTimetableStore';

/**
 * On-device learned energy rhythm. Everything here (ledger, ingested markers, distraction package
 * list) stays in AsyncStorage: this store never talks to Supabase or the AI Edge Function.
 */
interface PersistedAdaptiveState {
  profile: AdaptiveEnergyProfile;
  ledger: PendingBehaviorLedger;
  ingestedKeys: string[];
  distractionPackages: string[];
}

export interface AdaptiveEnergyState extends PersistedAdaptiveState {
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  recordFocusOutcome: (params: {
    endMs: number;
    elapsedMs: number;
    outcome: 'done' | 'partly_done' | 'stop';
  }) => Promise<void>;
  recordTaskChange: (prev: TaskBehaviorSnapshot | null | undefined, next: TaskBehaviorSnapshot) => Promise<void>;
  revertTaskChange: (restored: TaskBehaviorSnapshot, current: TaskBehaviorSnapshot) => Promise<void>;
  /** Resolves to the number of hours learned from, or null when the flush failed (it retries next time). */
  flushClosedHours: (nowMs?: number) => Promise<number | null>;
  resetLearnedRhythm: () => Promise<void>;
  clearAll: () => Promise<void>;
  setDistractionPackages: (packages: string[]) => Promise<void>;
}

const LEDGER_RETENTION_DAYS = 7;
const WELLBEING_SYNC_INTERVAL_MS = 30 * 60_000;

setDigitalWellbeingProvider(createDigitalWellbeingProvider(Platform.OS, DigitalWellbeingNative));

const persistence = persistAtomEffect<PersistedAdaptiveState>(STORAGE_KEYS.adaptiveEnergyStateAtom);

const initialState = (): PersistedAdaptiveState => ({
  profile: resetAdaptiveProfile(),
  ledger: {},
  ingestedKeys: [],
  distractionPackages: [...DEFAULT_DISTRACTION_PACKAGES],
});

function isSleepOrClassHour(dateIso: string, hour: number, timeZone: string): boolean {
  const w = normalizeRoutineProfile(useEnergyStore.getState().activeRoutineAtom);
  if (isHourInWindow(hour + 0.5, w.sleepHour, w.wakeHour)) return true;
  const classes = expandTimetableClassesForWindow(
    useTimetableStore.getState().classes,
    dateIso,
    dateIso,
    timeZone
  );
  return buildOccupiedIntervalsForDate(classes, dateIso, timeZone).some((c) =>
    intervalsOverlap(hour * 60, hour * 60 + 60, c.start, c.end)
  );
}

export const useAdaptiveEnergyStore = create<AdaptiveEnergyState>((set, get) => {
  const save = () => {
    const { profile, ledger, ingestedKeys, distractionPackages } = get();
    return persistence.save({ profile, ledger, ingestedKeys, distractionPackages });
  };

  const record = async (increments: BehaviorIncrement[]) => {
    if (increments.length === 0) return;
    set({ ledger: addBehaviorCounts(get().ledger, increments) });
    await save();
    await get().flushClosedHours();
  };

  return {
    ...initialState(),
    isHydrated: false,

    hydrate: async () => {
      try {
        const saved = await persistence.load();
        if (saved) {
          set({
            profile: sanitizeAdaptiveProfile(saved.profile),
            ledger: saved.ledger && typeof saved.ledger === 'object' ? saved.ledger : {},
            ingestedKeys: Array.isArray(saved.ingestedKeys) ? saved.ingestedKeys : [],
            distractionPackages: Array.isArray(saved.distractionPackages)
              ? saved.distractionPackages
              : [...DEFAULT_DISTRACTION_PACKAGES],
          });
        }
      } catch {
        // Corrupt state falls back to a neutral profile; never blocks startup
      }
      set({ isHydrated: true });
      void get().flushClosedHours();
    },

    recordFocusOutcome: async ({ endMs, elapsedMs, outcome }) => {
      const timeZone = getDeviceTimezone();
      if (outcome === 'stop') {
        if (elapsedMs < 60_000) return; // stopped within a minute: likely a mis-tap, not evidence
        const p = getLocalTimeParts(new Date(endMs), timeZone);
        await record([{ dateIso: p.dateStr, hour: p.hour % 24, counts: { focusAbandonedCount: 1 } }]);
        return;
      }
      await record(splitIntervalIntoLocalHours(endMs - elapsedMs, endMs, timeZone));
    },

    recordTaskChange: async (prev, next) => {
      await record(deriveTaskBehaviorIncrements(prev, next, Date.now(), getDeviceTimezone()));
    },

    revertTaskChange: async (restored, current) => {
      await record(
        negateBehaviorIncrements(
          deriveTaskBehaviorIncrements(restored, current, Date.now(), getDeviceTimezone())
        )
      );
    },

    flushClosedHours: async (nowMs = Date.now()) => {
      try {
        const timeZone = getDeviceTimezone();
        const now = getLocalTimeParts(new Date(nowMs), timeZone);
        const provider = getDigitalWellbeingProvider();
        const screenUsageKnown = provider.isSupported() && (await provider.hasPermission());

        const usageByDate: Record<string, HourlyScreenUsage[]> = {};
        if (screenUsageKnown) {
          const dates = new Set([
            now.dateStr,
            shiftDateString(now.dateStr, -1),
            ...Object.keys(get().ledger).map((k) => k.slice(0, 10)),
          ]);
          const packages = get().distractionPackages;
          for (const dateIso of dates) {
            usageByDate[dateIso] = await provider.getHourlyUsageBuckets(dateIso, packages);
          }
        }

        // Re-read state after the awaits so overlapping flushes stay idempotent
        const { profile, ledger, ingestedKeys } = get();
        const signals = buildClosedHourSignals({
          ledger,
          usageByDate,
          nowDateIso: now.dateStr,
          nowHour: now.hour % 24,
          ingestedKeys,
          isBlocked: (dateIso, hour) => isSleepOrClassHour(dateIso, hour, timeZone),
          screenUsageKnown,
        });
        const oldestKeptDate = shiftDateString(now.dateStr, -LEDGER_RETENTION_DAYS);
        const result = ingestHourlySignals({ profile, ingestedKeys }, signals);
        const done = new Set(result.ingestedKeys);
        const nextLedger = Object.fromEntries(
          Object.entries(ledger).filter(([k]) => !done.has(k) && k.slice(0, 10) >= oldestKeptDate)
        );

        const unchanged =
          result.profile === profile &&
          result.ingestedKeys.length === ingestedKeys.length &&
          Object.keys(nextLedger).length === Object.keys(ledger).length;
        if (unchanged) return 0;

        set({ profile: result.profile, ingestedKeys: result.ingestedKeys, ledger: nextLedger });
        await save();
        return result.appliedCount;
      } catch (err) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('[useAdaptiveEnergyStore] flush failed:', err);
        }
        return null;
      }
    },

    // Keeps ingestedKeys so already-seen hours are never re-learned after a reset
    resetLearnedRhythm: async () => {
      set({ profile: resetAdaptiveProfile(), ledger: {} });
      await save();
    },

    // Sign-out: one account's behavior never bleeds into the next
    clearAll: async () => {
      set({ ...initialState() });
      await persistence.reset();
    },

    setDistractionPackages: async (packages) => {
      set({ distractionPackages: [...new Set(packages.map((p) => p.trim()).filter(Boolean))] });
      await save();
    },
  };
});

let lastWellbeingSyncMs = 0;

/**
 * Foreground / "Sync now" entry point: feeds closed hours (with screen usage when Usage Access is granted)
 * into the engine. Idempotent via ingestedKeys; throttled so resumes don't re-query UsageStats constantly.
 */
export async function syncRecentDigitalWellbeing({ force = false }: { force?: boolean } = {}): Promise<number | null> {
  const nowMs = Date.now();
  if (!force && nowMs - lastWellbeingSyncMs < WELLBEING_SYNC_INTERVAL_MS) return 0;
  lastWellbeingSyncMs = nowMs;
  return useAdaptiveEnergyStore.getState().flushClosedHours(nowMs);
}
