import test from 'node:test';
import assert from 'node:assert/strict';

import { getScheduleSlipStatus, validateReplanOutput } from '../utils/replanValidation.ts';
import type { RoutineModel } from '../types/energy.ts';
import type { Task } from '../types/task.ts';

const routine: RoutineModel = {
  id: 'r1',
  wakeTime: '08:00',
  sleepTime: '00:30',
  chronotype: 'NIGHT_OWL',
};

const baseTasks = [
  {
    id: 't1',
    title: 'Write product spec',
    scheduledStartTime: '2026-11-27T09:00:00.000Z',
    durationMinutes: 60,
    category: 'deep_work',
  },
  {
    id: 't2',
    title: 'Inbox triage',
    scheduledStartTime: '2026-11-27T11:00:00.000Z',
    durationMinutes: 30,
    category: 'administration',
  },
];

test('Replan Validation: rejects before-wake, after-bedtime, overlaps, missing task, excess duration, and bad HH:MM', () => {
  const beforeWake = validateReplanOutput(
    [
      { taskId: 't1', title: 'Write product spec', originalStartTime: '00:00', newStartTime: '07:00', reason: 'early', indicator: 'peak' },
      { taskId: 't2', title: 'Inbox triage', originalStartTime: '00:00', newStartTime: '14:00', reason: 'slump', indicator: 'slump' },
    ],
    { remainingSchedule: baseTasks, routine, timeZone: 'UTC', currentDate: '2026-11-27' }
  );
  assert.equal(beforeWake.valid, false);
  assert.equal(beforeWake.reason, 'BEFORE_WAKE');

  const afterBedtime = validateReplanOutput(
    [
      { taskId: 't1', title: 'Write product spec', originalStartTime: '00:00', newStartTime: '23:45', reason: 'late', indicator: 'peak' },
      { taskId: 't2', title: 'Inbox triage', originalStartTime: '00:00', newStartTime: '14:00', reason: 'slump', indicator: 'slump' },
    ],
    { remainingSchedule: baseTasks, routine, timeZone: 'UTC', currentDate: '2026-11-27' }
  );
  assert.equal(afterBedtime.valid, false);
  assert.equal(afterBedtime.reason, 'AFTER_BEDTIME');

  const overlap = validateReplanOutput(
    [
      { taskId: 't1', title: 'Write product spec', originalStartTime: '00:00', newStartTime: '14:00', reason: 'p', indicator: 'peak' },
      { taskId: 't2', title: 'Inbox triage', originalStartTime: '00:00', newStartTime: '14:30', reason: 's', indicator: 'slump' },
    ],
    { remainingSchedule: baseTasks, routine, timeZone: 'UTC', currentDate: '2026-11-27' }
  );
  assert.equal(overlap.valid, false);
  assert.equal(overlap.reason, 'OVERLAPPING_TASKS');

  const missing = validateReplanOutput(
    [{ taskId: 't1', title: 'Write product spec', originalStartTime: '00:00', newStartTime: '14:00', reason: 'p', indicator: 'peak' }],
    { remainingSchedule: baseTasks, routine, timeZone: 'UTC', currentDate: '2026-11-27' }
  );
  assert.equal(missing.valid, false);
  assert.equal(missing.reason, 'MISSING_TASK');

  const tooLong = validateReplanOutput(
    [
      { taskId: 't1', title: 'Write product spec', originalStartTime: '00:00', newStartTime: '10:00', newEndTime: '11:30', reason: 'p', indicator: 'peak' },
      { taskId: 't2', title: 'Inbox triage', originalStartTime: '00:00', newStartTime: '14:00', reason: 's', indicator: 'slump' },
    ],
    { remainingSchedule: baseTasks, routine, timeZone: 'UTC', currentDate: '2026-11-27' }
  );
  assert.equal(tooLong.valid, false);
  assert.equal(tooLong.reason, 'DURATION_EXCEEDED');

  const badFormat = validateReplanOutput(
    [
      { taskId: 't1', title: 'Write product spec', originalStartTime: '00:00', newStartTime: '2:00 PM', reason: 'p', indicator: 'peak' },
      { taskId: 't2', title: 'Inbox triage', originalStartTime: '00:00', newStartTime: '15:00', reason: 's', indicator: 'slump' },
    ],
    { remainingSchedule: baseTasks, routine, timeZone: 'UTC', currentDate: '2026-11-27' }
  );
  assert.equal(badFormat.valid, false);
  assert.equal(badFormat.reason, 'INVALID_TIME');
});

test('Replan Validation: overrides AI originalStartTime with real task scheduled time and accepts after-midnight slot inside awake window', () => {
  const valid = validateReplanOutput(
    [
      { taskId: 't1', title: 'Write product spec', originalStartTime: '99:99', newStartTime: '22:30', reason: 'late focus', indicator: 'peak' },
      { taskId: 't2', title: 'Inbox triage', originalStartTime: '01:23', newStartTime: '00:00', reason: 'wrap-up before 00:30 bed', indicator: 'slump' },
    ],
    { remainingSchedule: baseTasks, routine, timeZone: 'UTC', currentDate: '2026-11-27' }
  );

  assert.equal(valid.valid, true);
  assert.equal(valid.changes[0].originalStartTime, '09:00');
  assert.equal(valid.changes[1].originalStartTime, '11:00');
});

test('Schedule Slip Status: never reports behind when zero tasks are overdue', () => {
  const now = new Date('2026-11-27T10:00:00.000Z');
  const futureTask: Task = {
    id: 't-future',
    title: 'Upcoming block',
    labelIds: [],
    priority: 'medium',
    requiredEnergy: 'medium',
    estimatedDurationMinutes: 30,
    isCompleted: false,
    scheduledStartTime: '2026-11-27T12:00:00.000Z',
    scheduledEndTime: '2026-11-27T12:30:00.000Z',
    dueDate: '2026-11-27',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const statusClear = getScheduleSlipStatus([futureTask], 'UTC', now);
  assert.equal(statusClear.isBehind, false);
  assert.equal(statusClear.overdueCount, 0);
  assert.equal(statusClear.overdueMinutes, 0);

  const overdueTask: Task = {
    ...futureTask,
    id: 't-late',
    scheduledStartTime: '2026-11-27T09:00:00.000Z',
    scheduledEndTime: '2026-11-27T09:30:00.000Z',
  };
  const statusBehind = getScheduleSlipStatus([overdueTask], 'UTC', now);
  assert.equal(statusBehind.isBehind, true);
  assert.equal(statusBehind.overdueCount, 1);
  assert.equal(statusBehind.overdueMinutes, 30);
});
