import { create } from 'zustand';
import { STORAGE_KEYS, persistAtomEffect } from '../utils/storage';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NotificationSettings,
  computeNotificationPlan,
} from '../utils/notificationPlan';
import {
  NotificationPermissionState,
  checkNotificationPermissionStatus,
  initializeNotifications,
  notificationScheduler,
  requestNotificationPermission,
} from '../services/notificationScheduler';
import { useTaskStore } from './useTaskStore';
import { useEnergyStore } from './useEnergyStore';
import { getDeviceTimezone } from '../utils/timezone';

export interface NotificationStoreState {
  settings: NotificationSettings;
  permissionStatus: NotificationPermissionState | 'unknown';
  scheduledCount: number;
  isHydrated: boolean;
  isReplanning: boolean;
  lastError: string | null;

  hydrate: () => Promise<void>;
  refreshPermissionStatus: () => Promise<NotificationPermissionState>;
  requestPermissionAndEnable: () => Promise<NotificationPermissionState>;
  updateSettings: (patch: Partial<NotificationSettings>) => Promise<void>;
  replanAll: () => Promise<void>;
}

const notificationSettingsPersistence = persistAtomEffect<NotificationSettings>(
  STORAGE_KEYS.notificationSettingsAtom,
  { defaultValue: DEFAULT_NOTIFICATION_SETTINGS }
);

export const useNotificationStore = create<NotificationStoreState>((set, get) => ({
  settings: DEFAULT_NOTIFICATION_SETTINGS,
  permissionStatus: 'unknown',
  scheduledCount: 0,
  isHydrated: false,
  isReplanning: false,
  lastError: null,

  hydrate: async () => {
    initializeNotifications();
    const stored = await notificationSettingsPersistence.load();
    const merged: NotificationSettings = {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...(stored || {}),
    };
    const perm = await checkNotificationPermissionStatus();
    set({
      settings: merged,
      permissionStatus: perm,
      isHydrated: true,
    });
    await get().replanAll();
  },

  refreshPermissionStatus: async () => {
    const perm = await checkNotificationPermissionStatus();
    set({ permissionStatus: perm });
    return perm;
  },

  requestPermissionAndEnable: async () => {
    const perm = await requestNotificationPermission();
    const nextSettings: NotificationSettings = {
      ...get().settings,
      enabled: perm === 'granted' ? true : get().settings.enabled,
    };
    await notificationSettingsPersistence.save(nextSettings);
    set({ permissionStatus: perm, settings: nextSettings });
    await get().replanAll();
    return perm;
  },

  updateSettings: async (patch) => {
    const nextSettings: NotificationSettings = {
      ...get().settings,
      ...patch,
    };
    await notificationSettingsPersistence.save(nextSettings);
    set({ settings: nextSettings, lastError: null });
    await get().replanAll();
  },

  replanAll: async () => {
    set({ isReplanning: true, lastError: null });
    try {
      const { settings } = get();
      const perm = await checkNotificationPermissionStatus();
      set({ permissionStatus: perm });

      if (!settings.enabled || perm !== 'granted') {
        await notificationScheduler.cancelAllManagedPlanNotifications();
        set({ scheduledCount: 0, isReplanning: false });
        return;
      }

      const tasks = useTaskStore.getState().tasks;
      const routine = useEnergyStore.getState().activeRoutineAtom;
      const plan = computeNotificationPlan({
        tasks,
        routine,
        settings,
        now: new Date(),
        timeZone: getDeviceTimezone(),
      });

      const count = await notificationScheduler.reconcilePlan(plan);
      set({ scheduledCount: count, isReplanning: false });
    } catch (err: any) {
      set({
        isReplanning: false,
        lastError: err?.message || 'Failed to update local notification schedule.',
      });
    }
  },
}));
