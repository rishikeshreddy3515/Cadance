import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  computeNotificationPlan,
  isTimeInQuietHours,
} from '../utils/notificationPlan.ts';
import type { RoutineModel } from '../types/energy.ts';
import type { Task } from '../types/task.ts';

const baseRoutine: RoutineModel = {
  id: 'r1',
  wakeTime: '06:30',
  sleepTime: '22:30',
  chronotype: 'MODERATE',
};

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: 't1',
    title: 'Write thesis draft',
    labelIds: [],
    requiredEnergy: 'high',
    category: 'deep_work',
    taskCategory: 'deep_work',
    priority: 'high',
    isCompleted: false,
    estimatedDurationMinutes: 60,
    durationMinutes: 60,
    createdAt: '2026-11-25T00:00:00.000Z',
    updatedAt: '2026-11-25T00:00:00.000Z',
    ...overrides,
  };
}

test('Quiet Hours: handles overnight wrap (22:00-07:00) and daytime bounds accurately', () => {
  assert.equal(isTimeInQuietHours('23:15', '22:00', '07:00'), true);
  assert.equal(isTimeInQuietHours('06:59', '22:00', '07:00'), true);
  assert.equal(isTimeInQuietHours('07:00', '22:00', '07:00'), false);
  assert.equal(isTimeInQuietHours('14:00', '22:00', '07:00'), false);

  assert.equal(isTimeInQuietHours('13:30', '13:00', '14:00'), true);
  assert.equal(isTimeInQuietHours('14:00', '13:00', '14:00'), false);
});

test('Notification Planner: honors master disable switch and per-type toggles', () => {
  const now = new Date('2026-11-25T03:00:00.000Z'); // 08:30 IST
  const tasks = [
    makeTask({
      id: 't1',
      scheduledStartTime: '2026-11-25T04:30:00.000Z', // 10:00 IST
      scheduledEndTime: '2026-11-25T05:30:00.000Z',   // 11:00 IST
    }),
  ];

  const disabledPlan = computeNotificationPlan({
    tasks,
    routine: baseRoutine,
    settings: { ...DEFAULT_NOTIFICATION_SETTINGS, enabled: false },
    now,
    timeZone: 'Asia/Kolkata',
  });
  assert.equal(disabledPlan.length, 0);

  const taskOnlyPlan = computeNotificationPlan({
    tasks,
    routine: baseRoutine,
    settings: {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      taskStartEnabled: true,
      taskLeadMinutes: 15,
      energyPeakEnabled: false,
      dailyPlanEnabled: false,
      overdueEnabled: false,
    },
    now,
    timeZone: 'Asia/Kolkata',
  });
  assert.equal(taskOnlyPlan.length, 1);
  assert.equal(taskOnlyPlan[0].type, 'task-start');
  // 10:00 IST minus 15m = 09:45 IST = 04:15 UTC
  assert.equal(taskOnlyPlan[0].fireAtIso, '2026-11-25T04:15:00.000Z');
});

test('Notification Planner: suppresses reminders in quiet hours and skips completed tasks', () => {
  const now = new Date('2026-11-25T16:00:00.000Z'); // 21:30 IST
  const tasks = [
    makeTask({
      id: 't-late',
      title: 'Late night review',
      scheduledStartTime: '2026-11-25T17:30:00.000Z', // 23:00 IST (inside 22:00-07:00 quiet)
      scheduledEndTime: '2026-11-25T18:00:00.000Z',
    }),
    makeTask({
      id: 't-done',
      title: 'Completed task',
      isCompleted: true,
      scheduledStartTime: '2026-11-26T04:30:00.000Z', // 10:00 IST next day
    }),
  ];

  const plan = computeNotificationPlan({
    tasks,
    routine: baseRoutine,
    settings: {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      quietHoursEnabled: true,
      quietStart: '22:00',
      quietEnd: '07:00',
      dailyPlanEnabled: true,
    },
    now,
    timeZone: 'Asia/Kolkata',
    horizonHours: 24,
  });

  // 23:00 IST task start & 06:45 IST (06:30+15m) daily plan both fall in [22:00, 07:00) and are suppressed;
  // Completed task produces zero notifications.
  assert.equal(plan.some((p) => p.key === 'task-start:t-late'), false);
  assert.equal(plan.some((p) => p.key === 'task-start:t-done'), false);
  assert.equal(plan.some((p) => p.type === 'daily-plan'), false);
});
