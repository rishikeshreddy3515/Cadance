import type { Chronotype, RoutineModel } from '../types/energy.ts';
import { decimalHourToTime, parseHHMM, timeToDecimalHour } from './timezone.ts';

export const DEFAULT_WAKE_TIME = '06:30';
export const DEFAULT_SLEEP_TIME = '22:30';
export const DEFAULT_CHRONOTYPE: Chronotype = 'MODERATE';

export function normalizeRoutineHHMM(value?: string | null, fallback = DEFAULT_WAKE_TIME): string {
  if (!value || typeof value !== 'string' || !value.includes(':')) {
    return fallback;
  }
  return parseHHMM(value, fallback).hhmm;
}

export function computeSleepDurationHours(wakeTime: string, sleepTime: string): number {
  const wakeH = timeToDecimalHour(normalizeRoutineHHMM(wakeTime, DEFAULT_WAKE_TIME));
  const sleepH = timeToDecimalHour(normalizeRoutineHHMM(sleepTime, DEFAULT_SLEEP_TIME));
  let duration = wakeH - sleepH;
  if (duration <= 0) {
    duration += 24;
  }
  return Math.round(duration * 10) / 10;
}

export function computeCaffeineCutoffTime(
  wakeTime: string,
  sleepTime: string,
  hoursBeforeSleep = 8.5
): string {
  const wakeH = timeToDecimalHour(normalizeRoutineHHMM(wakeTime, DEFAULT_WAKE_TIME));
  const sleepH = timeToDecimalHour(normalizeRoutineHHMM(sleepTime, DEFAULT_SLEEP_TIME));
  const unwrappedSleepH = sleepH <= wakeH ? sleepH + 24 : sleepH;
  const earliestReasonableCutoff = wakeH + 4.0;
  return decimalHourToTime(Math.max(earliestReasonableCutoff, unwrappedSleepH - hoursBeforeSleep));
}

export function hasValidWakeAndSleepTimes(routine?: Partial<RoutineModel> | null): boolean {
  if (!routine) return false;
  const wake = routine.wakeTime || routine.wake_time;
  const sleep = routine.sleepTime || routine.sleep_time;
  return Boolean(
    typeof wake === 'string' &&
      wake.includes(':') &&
      typeof sleep === 'string' &&
      sleep.includes(':')
  );
}

export function isDefaultRoutineBaseline(routine?: Partial<RoutineModel> | null): boolean {
  if (!routine) return true;
  if (routine.isDefault === true) return true;
  const wake = normalizeRoutineHHMM(routine.wakeTime || routine.wake_time, '');
  const sleep = normalizeRoutineHHMM(routine.sleepTime || routine.sleep_time, '');
  const chronotype = routine.chronotype || DEFAULT_CHRONOTYPE;
  const isBaselineWake = wake === '' || wake === DEFAULT_WAKE_TIME || wake === '07:00';
  const isBaselineSleep = sleep === '' || sleep === DEFAULT_SLEEP_TIME || sleep === '23:00';
  return isBaselineWake && isBaselineSleep && chronotype === DEFAULT_CHRONOTYPE && !routine.updatedAt;
}

export function isNonDefaultRoutine(routine?: Partial<RoutineModel> | null): boolean {
  if (!routine || !hasValidWakeAndSleepTimes(routine)) return false;
  if (routine.isDefault === false) return true;
  const wake = normalizeRoutineHHMM(routine.wakeTime || routine.wake_time, DEFAULT_WAKE_TIME);
  const sleep = normalizeRoutineHHMM(routine.sleepTime || routine.sleep_time, DEFAULT_SLEEP_TIME);
  return wake !== DEFAULT_WAKE_TIME || sleep !== DEFAULT_SLEEP_TIME || (routine.chronotype || DEFAULT_CHRONOTYPE) !== DEFAULT_CHRONOTYPE;
}

export function shouldIgnoreDefaultOverwrite(
  current: RoutineModel | null | undefined,
  incoming: RoutineModel | null | undefined,
  options?: { explicitReset?: boolean }
): boolean {
  if (options?.explicitReset) return false;
  if (!current || !isNonDefaultRoutine(current)) return false;
  if (!incoming || !hasValidWakeAndSleepTimes(incoming)) return true;
  if (incoming.isDefault === true) return true;
  const inWake = normalizeRoutineHHMM(incoming.wakeTime || incoming.wake_time, '');
  const inSleep = normalizeRoutineHHMM(incoming.sleepTime || incoming.sleep_time, '');
  if (!inWake || !inSleep) return true;
  return false;
}

export function normalizeSavedRoutine(routine: RoutineModel): RoutineModel {
  const wakeTime = normalizeRoutineHHMM(routine.wakeTime || routine.wake_time, DEFAULT_WAKE_TIME);
  const sleepTime = normalizeRoutineHHMM(routine.sleepTime || routine.sleep_time, DEFAULT_SLEEP_TIME);
  const targetSleepHours = computeSleepDurationHours(wakeTime, sleepTime);
  return {
    ...routine,
    wakeTime,
    wake_time: `${wakeTime}:00`,
    sleepTime,
    sleep_time: `${sleepTime}:00`,
    targetSleepHours,
    target_sleep_hours: targetSleepHours,
  };
}

function parseTimestampMs(value?: string | null): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function mergeRoutinesMostRecent(
  localRoutine: RoutineModel | null | undefined,
  remoteRoutine: RoutineModel | null | undefined
): { routine: RoutineModel; shouldPushLocal: boolean } {
  if (!remoteRoutine || !hasValidWakeAndSleepTimes(remoteRoutine)) {
    const safeLocal = normalizeSavedRoutine(localRoutine || {
      id: 'routine-default',
      wakeTime: DEFAULT_WAKE_TIME,
      sleepTime: DEFAULT_SLEEP_TIME,
      isDefault: true,
    });
    return {
      routine: safeLocal,
      shouldPushLocal: !safeLocal.isDefault && Boolean(isNonDefaultRoutine(safeLocal)),
    };
  }

  const normalizedRemote = normalizeSavedRoutine(remoteRoutine);

  if (!localRoutine || !hasValidWakeAndSleepTimes(localRoutine)) {
    return { routine: normalizedRemote, shouldPushLocal: false };
  }

  const normalizedLocal = normalizeSavedRoutine(localRoutine);
  const localCustom = isNonDefaultRoutine(normalizedLocal);
  const remoteDefault = normalizedRemote.isDefault === true || isDefaultRoutineBaseline(normalizedRemote);

  if (localCustom && remoteDefault) {
    return {
      routine: { ...normalizedLocal, pendingSync: true },
      shouldPushLocal: true,
    };
  }

  if (normalizedLocal.isDefault === true && !remoteDefault) {
    return { routine: normalizedRemote, shouldPushLocal: false };
  }

  const localTs = parseTimestampMs(normalizedLocal.updatedAt || normalizedLocal.updated_at);
  const remoteTs = parseTimestampMs(normalizedRemote.updatedAt || normalizedRemote.updated_at);

  if (localTs > remoteTs || normalizedLocal.pendingSync) {
    if (localCustom && (localTs >= remoteTs || normalizedLocal.pendingSync)) {
      return { routine: normalizedLocal, shouldPushLocal: true };
    }
  }

  if (remoteTs > localTs) {
    return { routine: { ...normalizedRemote, pendingSync: false }, shouldPushLocal: false };
  }

  if (localCustom) {
    return {
      routine: normalizedLocal,
      shouldPushLocal: Boolean(normalizedLocal.pendingSync),
    };
  }

  return { routine: normalizedRemote, shouldPushLocal: false };
}

export interface RoutineSyncDeps {
  loadLocal: () => Promise<RoutineModel | null>;
  saveLocal: (routine: RoutineModel) => Promise<void>;
  fetchRemote: (userId?: string) => Promise<RoutineModel | null>;
  saveRemote: (routine: RoutineModel, userId?: string) => Promise<RoutineModel>;
  defaultRoutine: RoutineModel;
  nowIso?: () => string;
}

export function createRoutineSyncCoordinator(deps: RoutineSyncDeps) {
  let current: RoutineModel = deps.defaultRoutine;
  const getNowIso = deps.nowIso || (() => new Date().toISOString());

  return {
    getCurrent: (): RoutineModel => current,

    async hydrate(userId?: string | null): Promise<RoutineModel> {
      const saved = await deps.loadLocal();
      if (saved && hasValidWakeAndSleepTimes(saved) && !shouldIgnoreDefaultOverwrite(current, saved)) {
        current = normalizeSavedRoutine(saved);
      } else if (!isNonDefaultRoutine(current)) {
        current = deps.defaultRoutine;
      }

      if (userId) {
        return this.syncWithServer(userId);
      }
      return current;
    },

    async saveUserRoutine(nextRoutine: RoutineModel, userId?: string | null): Promise<RoutineModel> {
      const stamped = normalizeSavedRoutine({
        ...nextRoutine,
        isDefault: false,
        updatedAt: nextRoutine.updatedAt || getNowIso(),
        updated_at: nextRoutine.updatedAt || getNowIso(),
        pendingSync: true,
      });

      current = stamped;
      await deps.saveLocal(stamped);

      if (!userId) {
        const localOnly = { ...stamped, pendingSync: false };
        current = localOnly;
        await deps.saveLocal(localOnly);
        return localOnly;
      }

      try {
        const saved = await deps.saveRemote(stamped, userId);
        const synced = normalizeSavedRoutine({
          ...stamped,
          ...saved,
          isDefault: false,
          pendingSync: false,
          updatedAt: saved.updatedAt || stamped.updatedAt,
          updated_at: saved.updatedAt || stamped.updatedAt,
        });
        current = synced;
        await deps.saveLocal(synced);
        return synced;
      } catch {
        return current;
      }
    },

    async syncWithServer(userId?: string): Promise<RoutineModel> {
      const persisted = await deps.loadLocal();
      const baseLocal =
        persisted && hasValidWakeAndSleepTimes(persisted) && !shouldIgnoreDefaultOverwrite(current, persisted)
          ? normalizeSavedRoutine(persisted)
          : current;

      let remote: RoutineModel | null = null;
      try {
        remote = await deps.fetchRemote(userId);
      } catch {
        current = baseLocal;
        return current;
      }

      const { routine: merged, shouldPushLocal } = mergeRoutinesMostRecent(baseLocal, remote);
      if (shouldIgnoreDefaultOverwrite(baseLocal, merged)) {
        current = baseLocal;
        return current;
      }

      current = merged;
      await deps.saveLocal(merged);

      if (shouldPushLocal && userId) {
        try {
          const pushed = await deps.saveRemote(merged, userId);
          const synced = normalizeSavedRoutine({
            ...merged,
            ...pushed,
            isDefault: false,
            pendingSync: false,
            updatedAt: pushed.updatedAt || merged.updatedAt,
          });
          current = synced;
          await deps.saveLocal(synced);
        } catch {
          const pending = { ...merged, pendingSync: true };
          current = pending;
          await deps.saveLocal(pending);
        }
      }

      return current;
    },

    applyExternalWrite(incoming: RoutineModel | null | undefined, options?: { explicitReset?: boolean }): RoutineModel {
      if (shouldIgnoreDefaultOverwrite(current, incoming, options)) {
        return current;
      }
      if (!incoming) return current;
      current = normalizeSavedRoutine(incoming);
      return current;
    },
  };
}
