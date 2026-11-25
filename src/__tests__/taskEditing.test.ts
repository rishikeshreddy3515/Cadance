import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDuplicatedTaskInput,
  buildTaskEditPatch,
  detectScheduleConflicts,
  isValidDateStr,
  isValidTimeHHMM,
  normalizeHHMM,
} from '../utils/taskEditing.ts';
import { buildTaskDbUpdatePayload } from '../utils/taskDbMapper.ts';
import type { Task } from '../types/task.ts';
import type { RoutineModel } from '../types/energy.ts';

const sampleRoutine: RoutineModel = {
  id: 'routine-test',
  userId: 'user-1',
  name: 'Balanced',
  wakeTime: '06:30',
  sleepTime: '22:30',
  chronotype: 'MODERATE',
  isDefault: false,
};

const baseTask: Task = {
  id: 'task-101',
  userId: 'user-1',
  title: 'Write API spec',
  description: 'Draft Zod contracts',
  projectId: 'proj-work',
  labelIds: ['lbl-focus'],
  priority: 'high',
  requiredEnergy: 'high',
  estimatedDurationMinutes: 60,
  durationMinutes: 60,
  taskCategory: 'deep_work',
  dueDate: '2026-11-25',
  scheduledEventId: 'event-task-task-101',
  scheduledStartTime: '2026-11-25T03:30:00.000Z', // 09:00 IST
  scheduledEndTime: '2026-11-25T04:30:00.000Z',
  isCompleted: false,
  isInPeakWindow: true,
  createdAt: '2026-11-25T02:00:00.000Z',
  updatedAt: '2026-11-25T02:00:00.000Z',
};

test('Task Editing: buildTaskEditPatch normalizes local wall-clock time to UTC ISO without double-T', () => {
  const { updates, startUtcIso, endUtcIso, isInPeak } = buildTaskEditPatch(
    baseTask,
    {
      title: '  Write final API spec  ',
      description: 'Updated notes',
      category: 'deep_work',
      priority: 'urgent',
      requiredEnergy: 'high',
      projectId: 'proj-personal',
      labelIds: ['lbl-quick', 'lbl-focus'],
      durationMinutes: 45,
      dueDate: '2026-11-26',
      scheduledDate: '2026-11-26',
      scheduledTime: '9:15',
      isScheduled: true,
    },
    sampleRoutine,
    'Asia/Kolkata'
  );

  assert.equal(updates.title, 'Write final API spec');
  assert.equal(updates.priority, 'urgent');
  assert.equal(updates.projectId, 'proj-personal');
  assert.equal(updates.durationMinutes, 45);
  assert.equal(startUtcIso, '2026-11-26T03:45:00.000Z');
  assert.equal(endUtcIso, '2026-11-26T04:30:00.000Z');
  assert.equal(isInPeak, true);
  assert.ok(!startUtcIso!.includes('T00:00:00T'));

  const dbPayload = buildTaskDbUpdatePayload(updates, 'Asia/Kolkata');
  assert.equal(dbPayload.scheduled_start, '2026-11-26T03:45:00.000Z');
  assert.equal(dbPayload.scheduled_end, '2026-11-26T04:30:00.000Z');
  assert.equal(dbPayload.priority, 'Urgent');
});

test('Task Editing: unscheduling sets clearSchedule and nulls Postgres schedule columns', () => {
  const { updates, startUtcIso } = buildTaskEditPatch(
    baseTask,
    {
      title: 'Move to backlog',
      category: 'administration',
      priority: 'low',
      requiredEnergy: 'low',
      projectId: 'proj-work',
      labelIds: [],
      durationMinutes: 30,
      dueDate: '2026-11-25',
      isScheduled: false,
    },
    sampleRoutine,
    'Asia/Kolkata'
  );

  assert.equal(startUtcIso, undefined);
  assert.equal(updates.clearSchedule, true);

  const dbPayload = buildTaskDbUpdatePayload(updates, 'Asia/Kolkata');
  assert.equal(dbPayload.scheduled_start, null);
  assert.equal(dbPayload.scheduled_end, null);
  assert.equal(dbPayload.scheduled_event_id, null);
});

test('Task Conflict Detection: flags overlapping locked events and ignores self', () => {
  const occupied = [
    {
      id: 'event-task-task-101',
      title: 'Write API spec',
      startTime: '2026-11-25T03:30:00.000Z',
      endTime: '2026-11-25T04:30:00.000Z',
    },
    {
      id: 'gcal-standup',
      title: 'Daily Standup',
      startTime: '2026-11-25T05:00:00.000Z',
      endTime: '2026-11-25T05:30:00.000Z',
    },
  ];

  // Same window as self -> no conflict
  const selfOnly = detectScheduleConflicts(
    '2026-11-25T03:30:00.000Z',
    60,
    occupied,
    ['task-101', 'event-task-task-101'],
    'Asia/Kolkata'
  );
  assert.equal(selfOnly.hasConflict, false);

  // Overlaps Daily Standup
  const clash = detectScheduleConflicts(
    '2026-11-25T04:45:00.000Z',
    45,
    occupied,
    ['task-101', 'event-task-task-101'],
    'Asia/Kolkata'
  );
  assert.equal(clash.hasConflict, true);
  assert.deepEqual(clash.conflictingTitles, ['Daily Standup']);
  assert.ok(clash.summary?.includes('Daily Standup'));
});

test('Task Duplicate & Time Validation: clones metadata cleanly without ID or double Copy suffix', () => {
  const cloned = buildDuplicatedTaskInput({ ...baseTask, title: 'Deep study (Copy)', isCompleted: true });
  assert.equal(cloned.title, 'Deep study (Copy)');
  assert.equal(cloned.id, undefined);
  assert.equal(cloned.isCompleted, false);
  assert.equal(cloned.scheduledEventId, undefined);
  assert.deepEqual(cloned.labelIds, ['lbl-focus']);

  assert.equal(isValidDateStr('2026-02-29'), false);
  assert.equal(isValidDateStr('2026-11-25'), true);
  assert.equal(isValidTimeHHMM('9:05'), true);
  assert.equal(normalizeHHMM('9:05'), '09:05');
  assert.equal(isValidTimeHHMM('25:00'), false);
});
