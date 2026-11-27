import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeCaffeineCutoffTime,
  computeSleepDurationHours,
  createRoutineSyncCoordinator,
  mergeRoutinesMostRecent,
  shouldIgnoreDefaultOverwrite,
} from '../utils/routinePersistence.ts';
import type { RoutineModel } from '../types/energy.ts';

const BASELINE_DEFAULT: RoutineModel = {
  id: 'routine-default',
  name: 'Circadian Baseline',
  wakeTime: '06:30',
  sleepTime: '22:30',
  targetSleepHours: 8,
  chronotype: 'MODERATE',
  isDefault: true,
};

test('Phase 0: post-midnight bedtime 00:30 with 08:00 wake computes sleep duration and cutoff across midnight', () => {
  assert.equal(computeSleepDurationHours('08:00', '00:30'), 7.5);
  assert.equal(computeSleepDurationHours('07:30', '01:00'), 6.5);
  assert.equal(computeCaffeineCutoffTime('08:00', '00:30'), '16:00');
});

test('Phase 0: saved 08:00 and 00:30 survive rehydrate, empty server profile, app resume, login, and offline failure', async () => {
  let localStore: RoutineModel | null = null;
  let remoteStore: RoutineModel | null = null;
  let networkOnline = true;
  let clockMs = Date.parse('2026-11-27T08:00:00.000Z');

  const coordinator = createRoutineSyncCoordinator({
    defaultRoutine: BASELINE_DEFAULT,
    loadLocal: async () => localStore,
    saveLocal: async (r) => {
      localStore = r;
    },
    fetchRemote: async () => {
      if (!networkOnline) throw new Error('Network offline');
      return remoteStore;
    },
    saveRemote: async (r) => {
      if (!networkOnline) throw new Error('Network offline');
      remoteStore = { ...r, isDefault: false };
      return remoteStore;
    },
    nowIso: () => {
      clockMs += 1000;
      return new Date(clockMs).toISOString();
    },
  });

  networkOnline = false;
  const savedOffline = await coordinator.saveUserRoutine(
    {
      id: 'routine-user',
      wakeTime: '08:00',
      sleepTime: '00:30',
      chronotype: 'NIGHT_OWL',
      isDefault: false,
    },
    'user-1'
  );
  assert.equal(savedOffline.wakeTime, '08:00');
  assert.equal(savedOffline.sleepTime, '00:30');
  assert.equal(savedOffline.targetSleepHours, 7.5);
  assert.equal(savedOffline.pendingSync, true);

  const afterEmptyServerSync = await coordinator.syncWithServer('user-1');
  assert.equal(afterEmptyServerSync.wakeTime, '08:00');
  assert.equal(afterEmptyServerSync.sleepTime, '00:30');

  remoteStore = {
    id: 'routine-seeded',
    wakeTime: '06:30',
    sleepTime: '22:30',
    chronotype: 'MODERATE',
    isDefault: true,
    updatedAt: '2026-11-27T07:00:00.000Z',
  };
  networkOnline = true;

  const afterResumeAndLogin = await coordinator.syncWithServer('user-1');
  assert.equal(afterResumeAndLogin.wakeTime, '08:00');
  assert.equal(afterResumeAndLogin.sleepTime, '00:30');
  assert.equal(afterResumeAndLogin.pendingSync, false);
  assert.equal(remoteStore.wakeTime, '08:00');
  assert.equal(remoteStore.sleepTime, '00:30');

  const rehydratedCoordinator = createRoutineSyncCoordinator({
    defaultRoutine: BASELINE_DEFAULT,
    loadLocal: async () => localStore,
    saveLocal: async (r) => {
      localStore = r;
    },
    fetchRemote: async () => null,
    saveRemote: async (r) => r,
  });

  const rehydrated = await rehydratedCoordinator.hydrate('user-1');
  assert.equal(rehydrated.wakeTime, '08:00');
  assert.equal(rehydrated.sleepTime, '00:30');
});

test('Phase 0: most-recently-updated server routine wins over older local custom routine', () => {
  const olderLocal: RoutineModel = {
    id: 'r1',
    wakeTime: '07:00',
    sleepTime: '23:00',
    isDefault: false,
    updatedAt: '2026-11-27T08:00:00.000Z',
  };
  const newerRemote: RoutineModel = {
    id: 'r1',
    wakeTime: '08:00',
    sleepTime: '00:30',
    isDefault: false,
    updatedAt: '2026-11-27T09:00:00.000Z',
  };

  const merged = mergeRoutinesMostRecent(olderLocal, newerRemote);
  assert.equal(merged.routine.wakeTime, '08:00');
  assert.equal(merged.routine.sleepTime, '00:30');
  assert.equal(merged.shouldPushLocal, false);
});

test('Phase 0 safeguard: ignores write replacing non-default routine with default values', () => {
  const custom: RoutineModel = {
    id: 'routine-custom',
    wakeTime: '08:00',
    sleepTime: '00:30',
    isDefault: false,
    updatedAt: '2026-11-27T08:00:00.000Z',
  };

  assert.equal(shouldIgnoreDefaultOverwrite(custom, BASELINE_DEFAULT), true);
  assert.equal(
    shouldIgnoreDefaultOverwrite(custom, { id: 'empty', wakeTime: '', sleepTime: '' }),
    true
  );

  const coordinator = createRoutineSyncCoordinator({
    defaultRoutine: BASELINE_DEFAULT,
    loadLocal: async () => custom,
    saveLocal: async () => {},
    fetchRemote: async () => null,
    saveRemote: async (r) => r,
  });

  coordinator.applyExternalWrite(custom);
  const afterBlockedDefault = coordinator.applyExternalWrite(BASELINE_DEFAULT);
  assert.equal(afterBlockedDefault.wakeTime, '08:00');
  assert.equal(afterBlockedDefault.sleepTime, '00:30');
});
