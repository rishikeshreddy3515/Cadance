import test from 'node:test';
import assert from 'node:assert/strict';
import { applyUndoToTaskList, createUndoTaskAction } from '../utils/taskUndo.ts';
import type { Task } from '../types/task.ts';

const baseTask: Task = {
  id: 'task-1',
  userId: 'u1',
  title: 'Write project summary',
  priority: 'high',
  requiredEnergy: 'high',
  estimatedDurationMinutes: 45,
  durationMinutes: 45,
  taskCategory: 'deep_work',
  category: 'deep_work',
  isCompleted: false,
  labelIds: [],
  dueDate: '2026-11-27',
  scheduledStartTime: '2026-11-27T05:00:00.000Z',
  scheduledEndTime: '2026-11-27T05:45:00.000Z',
  createdAt: '2026-11-27T00:00:00.000Z',
  updatedAt: '2026-11-27T00:00:00.000Z',
};

test('Phase 5: undo restores deleted task without duplicates', () => {
  const action = createUndoTaskAction('delete', 'Deleted "Write project summary"', [baseTask]);
  const restored = applyUndoToTaskList([], action);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].id, 'task-1');
  assert.equal(restored[0].title, 'Write project summary');
});

test('Phase 5: undo restores completed task back to active state', () => {
  const completedTask: Task = {
    ...baseTask,
    isCompleted: true,
    is_completed: true,
    completedAt: '2026-11-27T06:00:00.000Z',
  };
  const action = createUndoTaskAction('complete', 'Completed "Write project summary"', [baseTask]);
  const restored = applyUndoToTaskList([completedTask], action);
  assert.equal(restored[0].isCompleted, false);
  assert.equal(restored[0].completedAt, undefined);
});

test('Phase 5: undo restores moved task back to original time slot', () => {
  const movedTask: Task = {
    ...baseTask,
    scheduledStartTime: '2026-11-27T09:00:00.000Z',
    scheduledEndTime: '2026-11-27T09:45:00.000Z',
  };
  const action = createUndoTaskAction('move', 'Moved "Write project summary"', [baseTask]);
  const restored = applyUndoToTaskList([movedTask], action);
  assert.equal(restored[0].scheduledStartTime, '2026-11-27T05:00:00.000Z');
  assert.equal(restored[0].scheduledEndTime, '2026-11-27T05:45:00.000Z');
});
