import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildUserScopedMigrationTaskId,
  runGuestMigrationWithDeps,
  type GuestMigrationDeps,
} from '../services/guestMigration.ts';
import type { Task } from '../types/task.ts';

function createMemoryDeps(overrides?: Partial<GuestMigrationDeps>) {
  const store = new Map<string, any>();
  const upsertedRows: Record<string, any>[] = [];
  const remoteTasks: { id: string; title: string; scheduled_start: string | null }[] = [];
  let remoteRoutineExists = false;
  let profileUpdated = false;

  const deps: GuestMigrationDeps = {
    isConfigured: () => true,
    storageGet: async <T>(key: string) => (store.has(key) ? (store.get(key) as T) : null),
    storageSet: async <T>(key: string, val: T) => {
      store.set(key, val);
    },
    storageRemove: async (key: string) => {
      store.delete(key);
    },
    fetchExistingTasks: async () => remoteTasks,
    upsertTaskRow: async (row) => {
      upsertedRows.push(row);
      return { error: null };
    },
    fetchExistingRoutine: async () => remoteRoutineExists,
    upsertRoutineRow: async () => ({ error: null }),
    updateProfileOnboarding: async () => {
      profileUpdated = true;
      return { error: null };
    },
    tasksStorageKey: 'tasksAtom',
    routineStorageKey: 'activeRoutineAtom',
    onboardingStorageKey: 'hasCompletedOnboarding',
    timeZone: 'Asia/Kolkata',
    ...overrides,
  };

  return {
    store,
    upsertedRows,
    remoteTasks,
    setRemoteRoutineExists: (v: boolean) => {
      remoteRoutineExists = v;
    },
    wasProfileUpdated: () => profileUpdated,
    deps,
  };
}

test('Guest Migration: rejects guest users and makes zero remote writes', async () => {
  const ctx = createMemoryDeps();
  const resGuest = await runGuestMigrationWithDeps('guest-user-12345', ctx.deps);
  assert.equal(resGuest.completed, false);
  assert.equal(resGuest.migratedTasks, 0);
  assert.equal(ctx.upsertedRows.length, 0);
});

test('Guest Migration: converts wall-clock timestamps using user timezone & isolates IDs across users', async () => {
  const ctx = createMemoryDeps();
  const localTasks: Partial<Task>[] = [
    {
      id: 'task-local-1',
      userId: 'guest-user-12345',
      title: 'Deep Focus Draft',
      scheduledStartTime: '2026-11-25T09:00:00',
      scheduledEndTime: '2026-11-25T10:00:00',
      durationMinutes: 60,
      priority: 'high',
      requiredEnergy: 'high',
      taskCategory: 'deep_work',
      labelIds: [],
    },
  ];
  await ctx.deps.storageSet('tasksAtom', localTasks);
  await ctx.deps.storageSet('hasCompletedOnboarding', true);

  const userA = 'aaaaaaaa-1111-2222-3333-444444444444';
  const userB = 'bbbbbbbb-1111-2222-3333-444444444444';
  const idA = buildUserScopedMigrationTaskId(userA, 'task-local-1');
  const idB = buildUserScopedMigrationTaskId(userB, 'task-local-1');
  assert.notEqual(idA, idB, 'Cross-account migrations must never collide on primary keys');

  const res = await runGuestMigrationWithDeps(userA, ctx.deps);
  assert.equal(res.completed, true);
  assert.equal(res.migratedTasks, 1);
  assert.equal(ctx.upsertedRows.length, 1);
  assert.equal(ctx.upsertedRows[0].id, idA);
  // 09:00 IST (+05:30) == 03:30 UTC
  assert.equal(ctx.upsertedRows[0].scheduled_start, '2026-11-25T03:30:00.000Z');
  assert.equal(ctx.wasProfileUpdated(), true);
});

test('Guest Migration: preserves unmigrated tasks on mid-flight failure and resumes cleanly without duplicates', async () => {
  let attempt = 0;
  const ctx = createMemoryDeps({
    upsertTaskRow: async (row) => {
      attempt++;
      if (attempt === 2) {
        return { error: new Error('Simulated network timeout on task #2') };
      }
      ctx.upsertedRows.push(row);
      ctx.remoteTasks.push({
        id: row.id,
        title: row.title,
        scheduled_start: row.scheduled_start,
      });
      return { error: null };
    },
  });

  await ctx.deps.storageSet('tasksAtom', [
    {
      id: 'g-1',
      userId: 'guest-user-12345',
      title: 'Task One',
      priority: 'high',
      requiredEnergy: 'high',
      estimatedDurationMinutes: 30,
      labelIds: [],
    },
    {
      id: 'g-2',
      userId: 'guest-user-12345',
      title: 'Task Two',
      priority: 'medium',
      requiredEnergy: 'medium',
      estimatedDurationMinutes: 45,
      labelIds: [],
    },
  ]);

  const userId = 'cccccccc-1111-2222-3333-444444444444';

  // Run 1: Task 1 succeeds, Task 2 fails -> must NOT mark completed
  const firstRun = await runGuestMigrationWithDeps(userId, ctx.deps);
  assert.equal(firstRun.completed, false);
  assert.equal(firstRun.migratedTasks, 1);
  assert.equal(firstRun.pendingTaskCount, 1);
  assert.equal(ctx.upsertedRows.length, 1);

  // Run 2 (retry): Task 1 is skipped as already migrated, Task 2 succeeds, no duplicate upserts!
  const secondRun = await runGuestMigrationWithDeps(userId, ctx.deps);
  assert.equal(secondRun.completed, true);
  assert.equal(secondRun.migratedTasks, 1);
  assert.equal(secondRun.pendingTaskCount, 0);
  assert.equal(ctx.upsertedRows.length, 2);
  assert.equal(ctx.upsertedRows[0].title, 'Task One');
  assert.equal(ctx.upsertedRows[1].title, 'Task Two');

  // Run 3 (idempotent replay): returns completed without redundant calls
  const thirdRun = await runGuestMigrationWithDeps(userId, ctx.deps);
  assert.equal(thirdRun.completed, true);
  assert.equal(thirdRun.migratedTasks, 0);
  assert.equal(ctx.upsertedRows.length, 2);
});
