import { create } from 'zustand';
import { STORAGE_KEYS, persistAtomEffect, storage } from '../utils/storage';
import {
  ActiveFocusSession,
  FocusStats,
  computeFocusElapsedMs,
  computeFocusRemainingMs,
  createInitialFocusStats,
  normalizeFocusStatsForDate,
  pauseFocusSession,
  recordCompletedFocusStats,
  resumeFocusSession,
} from '../utils/focusSessionMath';
import { notificationScheduler } from '../services/notificationScheduler';
import { useTaskStore } from './useTaskStore';
import { useAdaptiveEnergyStore } from './useAdaptiveEnergyStore';
import { getDeviceTimezone, getLocalDateString } from '../utils/timezone';

export interface FocusStartTarget {
  id: string;
  title: string;
  durationMinutes?: number;
  estimatedDurationMinutes?: number;
}

export interface FocusState {
  activeSession: ActiveFocusSession | null;
  stats: FocusStats;
  isModalOpen: boolean;
  isHydrated: boolean;

  hydrate: () => Promise<void>;
  startFocus: (target: FocusStartTarget | null, durationMinutesOverride?: number) => Promise<void>;
  pauseFocus: () => Promise<void>;
  resumeFocus: () => Promise<void>;
  finishFocus: (outcome: 'done' | 'partly_done' | 'stop') => Promise<number>;
  openModal: () => void;
  closeModal: () => void;
}

const activeFocusPersistence = persistAtomEffect<ActiveFocusSession | null>(
  STORAGE_KEYS.activeFocusSessionAtom,
  { defaultValue: null }
);

const focusStatsPersistence = persistAtomEffect<FocusStats>(
  STORAGE_KEYS.focusSessionsStatsAtom,
  { defaultValue: createInitialFocusStats(getLocalDateString(new Date(), getDeviceTimezone())) }
);

export const useFocusStore = create<FocusState>((set, get) => ({
  activeSession: null,
  stats: createInitialFocusStats(getLocalDateString(new Date(), getDeviceTimezone())),
  isModalOpen: false,
  isHydrated: false,

  hydrate: async () => {
    const todayStr = getLocalDateString(new Date(), getDeviceTimezone());
    const [storedSession, storedStats] = await Promise.all([
      activeFocusPersistence.load(),
      focusStatsPersistence.load(),
    ]);

    const normalizedStats = normalizeFocusStatsForDate(
      storedStats || createInitialFocusStats(todayStr),
      todayStr
    );
    await focusStatsPersistence.save(normalizedStats);

    set({
      activeSession: storedSession || null,
      stats: normalizedStats,
      isHydrated: true,
    });

    if (storedSession && storedSession.status === 'running') {
      const remMs = computeFocusRemainingMs(storedSession, Date.now());
      void notificationScheduler.presentOngoingFocusNotification(storedSession.taskTitle);
      if (remMs > 5_000) {
        void notificationScheduler.scheduleFocusCompletionNotification(
          storedSession.taskId || storedSession.id,
          storedSession.taskTitle,
          Date.now() + remMs,
          storedSession.plannedMinutes
        );
      }
    }
  },

  startFocus: async (target, durationMinutesOverride) => {
    const rawMins =
      durationMinutesOverride ??
      target?.durationMinutes ??
      target?.estimatedDurationMinutes ??
      25;
    const plannedMinutes = Math.max(5, Math.min(180, Math.round(rawMins)));
    const nowMs = Date.now();
    const taskTitle = target?.title?.trim() || 'Calm Focus Block';

    const session: ActiveFocusSession = {
      id: `focus-${nowMs}`,
      taskId: target?.id || null,
      taskTitle,
      plannedMinutes,
      status: 'running',
      startedAtMs: nowMs,
      runningSinceMs: nowMs,
      accumulatedMs: 0,
    };

    await activeFocusPersistence.save(session);
    set({ activeSession: session, isModalOpen: true });

    await Promise.all([
      notificationScheduler.presentOngoingFocusNotification(taskTitle),
      notificationScheduler.scheduleFocusCompletionNotification(
        session.taskId || session.id,
        taskTitle,
        nowMs + plannedMinutes * 60_000,
        plannedMinutes
      ),
    ]);
  },

  pauseFocus: async () => {
    const cur = get().activeSession;
    if (!cur || cur.status === 'paused') return;

    const paused = pauseFocusSession(cur, Date.now());
    await activeFocusPersistence.save(paused);
    set({ activeSession: paused });

    await notificationScheduler.cancelFocusCompletionNotification();
  },

  resumeFocus: async () => {
    const cur = get().activeSession;
    if (!cur || cur.status === 'running') return;

    const nowMs = Date.now();
    const resumed = resumeFocusSession(cur, nowMs);
    await activeFocusPersistence.save(resumed);
    set({ activeSession: resumed });

    const remMs = computeFocusRemainingMs(resumed, nowMs);
    await Promise.all([
      notificationScheduler.presentOngoingFocusNotification(resumed.taskTitle),
      remMs > 5_000
        ? notificationScheduler.scheduleFocusCompletionNotification(
            resumed.taskId || resumed.id,
            resumed.taskTitle,
            nowMs + remMs,
            resumed.plannedMinutes
          )
        : Promise.resolve(),
    ]);
  },

  finishFocus: async (outcome) => {
    const cur = get().activeSession;
    if (!cur) {
      set({ isModalOpen: false });
      return 0;
    }

    const nowMs = Date.now();
    const elapsedMs = computeFocusElapsedMs(cur, nowMs);
    const loggedMinutes =
      elapsedMs >= 30_000 ? Math.max(1, Math.round(elapsedMs / 60_000)) : 0;

    await Promise.all([
      notificationScheduler.dismissOngoingFocusNotification(),
      notificationScheduler.cancelFocusCompletionNotification(),
    ]);

    await storage.remove(STORAGE_KEYS.activeFocusSessionAtom);
    set({ activeSession: null, isModalOpen: false });
    void useAdaptiveEnergyStore.getState().recordFocusOutcome({ endMs: nowMs, elapsedMs, outcome });

    if (outcome === 'done' || outcome === 'partly_done') {
      const todayStr = getLocalDateString(new Date(), getDeviceTimezone());
      const nextStats = recordCompletedFocusStats(get().stats, elapsedMs, todayStr);
      await focusStatsPersistence.save(nextStats);
      set({ stats: nextStats });

      if (outcome === 'done' && cur.taskId) {
        const taskStore = useTaskStore.getState();
        const linkedTask = taskStore.tasks.find((t) => t.id === cur.taskId);
        if (linkedTask && !linkedTask.isCompleted) {
          await taskStore.toggleTaskCompletion(cur.taskId);
        } else {
          await taskStore.updateTask(cur.taskId, {
            isCompleted: true,
            is_completed: true,
            completedAt: new Date(nowMs).toISOString(),
          });
        }
      }
      return loggedMinutes;
    }

    return 0;
  },

  openModal: () => set({ isModalOpen: true }),
  closeModal: () => set({ isModalOpen: false }),
}));
