import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTaskDbUpdatePayload,
  isTransientNetworkError,
  normalizeBiometricSource,
  normalizeTimestampForDb,
} from '../utils/taskDbMapper.ts';

test('Data Layer Mapper: buildTaskDbUpdatePayload converts all fields to strict snake_case DB columns', () => {
  const payload = buildTaskDbUpdatePayload(
    {
      title: 'Review RLS policies',
      scheduledStartTime: '2026-11-25T10:30:00',
      scheduledEndTime: '2026-11-25T11:30:00',
      priority: 'urgent',
      isCompleted: true,
      taskCategory: 'deep_work',
      durationMinutes: 60,
      actualMinutes: 55,
      dueAt: '2026-11-26T17:00:00',
      isInPeakWindow: true,
    },
    'Asia/Kolkata'
  );

  assert.equal(payload.title, 'Review RLS policies');
  assert.equal(payload.priority, 'Urgent');
  assert.equal(payload.is_completed, true);
  assert.ok(typeof payload.completed_at === 'string');
  assert.equal(payload.task_category, 'deep_work');
  assert.equal(payload.duration_minutes, 60);
  assert.equal(payload.actual_minutes, 55);
  assert.equal(payload.is_in_peak_window, true);
  // 10:30 IST -> 05:00Z
  assert.equal(payload.scheduled_start, '2026-11-25T05:00:00.000Z');
  assert.equal(payload.scheduled_end, '2026-11-25T06:00:00.000Z');
  assert.equal(payload.due_at, '2026-11-26T11:30:00.000Z');

  // Verify ZERO camelCase keys leak into Postgres payload (critical for offline queue flush)
  assert.equal('scheduledStartTime' in payload, false);
  assert.equal('isCompleted' in payload, false);
  assert.equal('taskCategory' in payload, false);
});

test('Data Layer Mapper: normalizeTimestampForDb repairs legacy double-T timestamps cleanly', () => {
  const normalized = normalizeTimestampForDb('2026-11-25T09:00:00T14:30:00', 'UTC');
  assert.equal(normalized, '2026-11-25T14:30:00.000Z');
});

test('Data Layer Error Classification: separates permanent SQL/RLS errors from transient offline errors', () => {
  assert.equal(isTransientNetworkError({ code: '23505', message: 'duplicate key' }), false);
  assert.equal(isTransientNetworkError({ code: '42501', message: 'violates row-level security' }), false);
  assert.equal(isTransientNetworkError({ code: 'PGRST116', message: 'schema mismatch' }), false);
  assert.equal(isTransientNetworkError(new Error('Network request failed')), true);
  assert.equal(isTransientNetworkError(new Error('Fetch timeout')), true);
});

test('Biometrics Source Integrity: unavailable never upgrades to measured', () => {
  assert.equal(normalizeBiometricSource('unavailable'), 'unavailable');
  assert.equal(normalizeBiometricSource('estimated'), 'estimated');
  assert.equal(normalizeBiometricSource('measured'), 'measured');
  assert.equal(normalizeBiometricSource(undefined), 'unavailable');
  assert.equal(normalizeBiometricSource('bogus'), 'unavailable');
});
