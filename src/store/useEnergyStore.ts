import { create } from 'zustand';
import { STORAGE_KEYS, persistAtomEffect } from '../utils/storage';
import {
  RoutineModel,
  DailyBiometrics,
  BoostOption,
  TimelineSlotMap,
  CircadianPhases,
  IdealMealsPlan,
  EnergyPoint,
} from '../types/energy';
import {
  DEFAULT_ROUTINE,
  DEFAULT_BIOMETRICS,
  DEFAULT_BOOST_OPTIONS,
  calculateCircadianPhases,
  compute24HourEnergyCurve,
  energyService,
} from '../api/energyService';
import { energy } from '../engine/circadianEngine';
import { getAuthenticatedSupabaseUser } from '../api/supabaseClient';
import { getDeviceTimezone, getLocalDateString, getLocalTimeParts } from '../utils/timezone';
import {
  hasValidWakeAndSleepTimes,
  isNonDefaultRoutine,
  mergeRoutinesMostRecent,
  normalizeSavedRoutine,
  shouldIgnoreDefaultOverwrite,
} from '../utils/routinePersistence';

export interface EnergyLifecycleHooks {
  onRoutineSaved?: (routine: RoutineModel) => void | Promise<void>;
}

const energyLifecycleHooks: EnergyLifecycleHooks = {};

export function registerEnergyLifecycleHooks(hooks: EnergyLifecycleHooks): void {
  if (hooks.onRoutineSaved) energyLifecycleHooks.onRoutineSaved = hooks.onRoutineSaved;
}

export interface EnergyState {
  activeRoutineAtom: RoutineModel;
  boostingEnergyAtom: boolean;
  selectedEnergyBoostOptionsAtom: BoostOption[];
  energyboostOptionsTimelineAtom: TimelineSlotMap;

  dailyBiometrics: DailyBiometrics;
  idealMealsPlan: IdealMealsPlan | null;
  isLoading: boolean;
  isHydrated: boolean;
  lastError: string | null;

  hydrate: () => Promise<void>;
  fetchDailyBiometrics: (dateStr?: string) => Promise<DailyBiometrics>;
  fetchRoutine: (userId?: string) => Promise<RoutineModel>;
  setActiveRoutine: (routine: RoutineModel) => Promise<void>;
  toggleBoostOption: (boostId: string) => Promise<void>;
  setBoostingEnergy: (boosting: boolean) => void;
  fetchCircadianData: (dateStr?: string) => Promise<void>;

  circadianPhaseSelector: () => CircadianPhases;
  energyTimelineSelector: () => EnergyPoint[];
  currentEnergyScoreSelector: () => { score: number; phaseName: string; color: string };
}

const activeRoutinePersistence = persistAtomEffect<RoutineModel>(
  STORAGE_KEYS.activeRoutineAtom,
  { defaultValue: DEFAULT_ROUTINE }
);

const selectedBoostsPersistence = persistAtomEffect<BoostOption[]>(
  STORAGE_KEYS.selectedEnergyBoostOptionsAtom,
  { defaultValue: DEFAULT_BOOST_OPTIONS }
);

const deriveTimelineSlotMap = (boosts: BoostOption[]): TimelineSlotMap => {
  const map: TimelineSlotMap = {};
  for (const boost of boosts) {
    if (!boost.isActive) continue;
    const slotKey = boost.scheduledTime;
    if (!map[slotKey]) {
      map[slotKey] = {
        activeBoosts: [],
        totalEnergyOffset: 0,
      };
    }
    map[slotKey].activeBoosts.push(boost);
    map[slotKey].totalEnergyOffset += boost.energyDelta;
  }
  return map;
};

export const useEnergyStore = create<EnergyState>((set, get) => ({
  activeRoutineAtom: DEFAULT_ROUTINE,
  boostingEnergyAtom: false,
  selectedEnergyBoostOptionsAtom: DEFAULT_BOOST_OPTIONS,
  energyboostOptionsTimelineAtom: deriveTimelineSlotMap(DEFAULT_BOOST_OPTIONS),

  dailyBiometrics: DEFAULT_BIOMETRICS,
  idealMealsPlan: null,
  isLoading: false,
  isHydrated: false,
  lastError: null,

  hydrate: async () => {
    try {
      const [savedRoutine, savedBoosts] = await Promise.all([
        activeRoutinePersistence.load(),
        selectedBoostsPersistence.load(),
      ]);

      const currentInMemory = get().activeRoutineAtom;
      let routine = currentInMemory;
      if (
        savedRoutine &&
        hasValidWakeAndSleepTimes(savedRoutine) &&
        !shouldIgnoreDefaultOverwrite(currentInMemory, savedRoutine)
      ) {
        routine = normalizeSavedRoutine(savedRoutine);
      } else if (!isNonDefaultRoutine(currentInMemory)) {
        routine = DEFAULT_ROUTINE;
      }

      const boosts = savedBoosts && savedBoosts.length > 0 ? savedBoosts : DEFAULT_BOOST_OPTIONS;
      const timelineMap = deriveTimelineSlotMap(boosts);

      set({
        activeRoutineAtom: routine,
        selectedEnergyBoostOptionsAtom: boosts,
        energyboostOptionsTimelineAtom: timelineMap,
        isHydrated: true,
      });

      const realUser = await getAuthenticatedSupabaseUser();
      if (realUser) {
        await Promise.all([
          get().fetchRoutine(realUser.id),
          get().fetchDailyBiometrics(),
          get().fetchCircadianData(),
        ]);
      } else {
        await get().fetchCircadianData();
      }
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[useEnergyStore] Hydration error:', err);
      }
      set({ isHydrated: true });
    }
  },

  fetchDailyBiometrics: async (dateStr?: string): Promise<DailyBiometrics> => {
    try {
      const bio = await energyService.fetchDailyBiometrics(dateStr);
      set({ dailyBiometrics: bio });
      return bio;
    } catch {
      return get().dailyBiometrics;
    }
  },

  fetchRoutine: async (userId?: string): Promise<RoutineModel> => {
    let baseLocal = get().activeRoutineAtom;
    if (!isNonDefaultRoutine(baseLocal)) {
      const persisted = await activeRoutinePersistence.load();
      if (persisted && hasValidWakeAndSleepTimes(persisted) && !shouldIgnoreDefaultOverwrite(baseLocal, persisted)) {
        baseLocal = normalizeSavedRoutine(persisted);
      }
    }

    try {
      const remoteRoutine = await energyService.fetchRoutine(userId);
      const { routine: merged, shouldPushLocal } = mergeRoutinesMostRecent(baseLocal, remoteRoutine);

      if (shouldIgnoreDefaultOverwrite(baseLocal, merged)) {
        return baseLocal;
      }

      set({ activeRoutineAtom: merged });
      await activeRoutinePersistence.save(merged);

      if (shouldPushLocal) {
        try {
          const pushed = await energyService.saveRoutine(merged, userId);
          const synced = normalizeSavedRoutine({
            ...merged,
            ...pushed,
            isDefault: false,
            pendingSync: false,
          });
          set({ activeRoutineAtom: synced });
          await activeRoutinePersistence.save(synced);
          return synced;
        } catch {
          const pending = { ...merged, pendingSync: true };
          set({ activeRoutineAtom: pending });
          await activeRoutinePersistence.save(pending);
          return pending;
        }
      }

      return merged;
    } catch {
      return baseLocal;
    }
  },

  setActiveRoutine: async (routine: RoutineModel) => {
    const prevRoutine = get().activeRoutineAtom;
    if (shouldIgnoreDefaultOverwrite(prevRoutine, routine)) {
      return;
    }

    const nowIso = new Date().toISOString();
    const updatedRoutine = normalizeSavedRoutine({
      ...routine,
      isDefault: false,
      updatedAt: routine.updatedAt || nowIso,
      updated_at: routine.updatedAt || nowIso,
      pendingSync: true,
    });

    set({ activeRoutineAtom: updatedRoutine, lastError: null });
    await activeRoutinePersistence.save(updatedRoutine);
    void energyLifecycleHooks.onRoutineSaved?.(updatedRoutine);

    try {
      const realUser = await getAuthenticatedSupabaseUser();
      if (realUser) {
        const saved = await energyService.saveRoutine(updatedRoutine, realUser.id);
        const synced = normalizeSavedRoutine({
          ...updatedRoutine,
          ...saved,
          isDefault: false,
          pendingSync: false,
          updatedAt: saved.updatedAt || updatedRoutine.updatedAt,
          updated_at: saved.updatedAt || updatedRoutine.updatedAt,
        });
        set({ activeRoutineAtom: synced, lastError: null });
        await activeRoutinePersistence.save(synced);
        void energyLifecycleHooks.onRoutineSaved?.(synced);
      } else {
        const localSaved = { ...updatedRoutine, pendingSync: false };
        set({ activeRoutineAtom: localSaved, lastError: null });
        await activeRoutinePersistence.save(localSaved);
      }
    } catch (e: any) {
      set({
        activeRoutineAtom: { ...updatedRoutine, pendingSync: true },
        lastError: e?.message || 'Saved locally; cloud sync pending',
      });
      await activeRoutinePersistence.save({ ...updatedRoutine, pendingSync: true });
    }
    await get().fetchCircadianData();
  },

  toggleBoostOption: async (boostId: string) => {
    const current = get().selectedEnergyBoostOptionsAtom;
    const updated = current.map((b) =>
      b.id === boostId ? { ...b, isActive: !b.isActive } : b
    );
    const timelineMap = deriveTimelineSlotMap(updated);

    set({
      selectedEnergyBoostOptionsAtom: updated,
      energyboostOptionsTimelineAtom: timelineMap,
    });

    await selectedBoostsPersistence.save(updated);
  },

  setBoostingEnergy: (boosting: boolean) => {
    set({ boostingEnergyAtom: boosting });
  },

  fetchCircadianData: async (dateStr?: string) => {
    const todayStr = dateStr || getLocalDateString(new Date(), getDeviceTimezone());
    const { activeRoutineAtom } = get();
    set({ isLoading: true });

    try {
      const meals = await energyService.generateIdealMeals(activeRoutineAtom, todayStr);
      set({
        idealMealsPlan: meals,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
    }
  },

  circadianPhaseSelector: () => {
    return calculateCircadianPhases(get().activeRoutineAtom);
  },

  energyTimelineSelector: () => {
    const { activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics } = get();
    return compute24HourEnergyCurve(
      activeRoutineAtom,
      selectedEnergyBoostOptionsAtom,
      dailyBiometrics
    );
  },

  currentEnergyScoreSelector: () => {
    const { activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics } = get();
    const parts = getLocalTimeParts(new Date(), getDeviceTimezone());
    const ev = energy(
      parts.decimalHour,
      activeRoutineAtom,
      selectedEnergyBoostOptionsAtom,
      dailyBiometrics
    );
    return {
      score: ev.boostedScore,
      phaseName: ev.phase,
      color: ev.color,
    };
  },
}));
