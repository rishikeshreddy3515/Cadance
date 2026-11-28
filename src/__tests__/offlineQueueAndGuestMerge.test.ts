import test from 'node:test';
import assert from 'node:assert/strict';

import { nextRetryState } from '../utils/taskDbMapper.ts';
import { loadUnmigratedGuestTasks } from '../services/guestMigration.ts';
import type { Task } from '../types/task.ts';

test('offline failures never use up a queued mutation retry budget', () => {
  let mut: { id: string; retryCount?: number } | null = { id: 'm1', retryCount: 0 };
  for (let i = 0; i < 20; i++) {
    mut = nextRetryState(mut!, { message: 'TypeError: Network request failed' });
  }
  assert.deepEqual(mut, { id: 'm1', retryCount: 0 });
});

test('permanent DB rejections drop the mutation after 5 retries', () => {
  let mut: { id: string; retryCount?: number } | null = { id: 'm1' };
  const rejected = { code: '23505', message: 'duplicate key' };
  for (let i = 0; i < 5; i++) mut = nextRetryState(mut!, rejected);
  assert.equal(mut?.retryCount, 5);
  assert.equal(nextRetryState(mut!, rejected), null);
});

function fakeStorage(values: Record<string, unknown>) {
  return async <T,>(k: string) => (values[k] ?? null) as T | null;
}

const local = [
  { id: 'g1', userId: 'guest-local', title: 'Guest A' },
  { id: 'g2', title: 'Guest B (no owner)' },
  { id: 'r1', userId: 'user-1', title: 'Already cloud' },
] as Task[];

test('remote refresh keeps guest tasks that have not been migrated yet', async () => {
  const kept = await loadUnmigratedGuestTasks(
    'user-1',
    local,
    fakeStorage({ 'cadence_guest_migrated_ids_user-1': ['g1'] })
  );
  assert.deepEqual(kept.map((t) => t.id), ['g2']);
});

test('nothing is kept once migration has completed', async () => {
  const kept = await loadUnmigratedGuestTasks(
    'user-1',
    local,
    fakeStorage({ 'cadence_guest_migrated_user-1': true })
  );
  assert.deepEqual(kept, []);
});
