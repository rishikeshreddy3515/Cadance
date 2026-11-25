import test from 'node:test';
import assert from 'node:assert/strict';
import {
  minimizeRoutineContext,
  minimizeTaskSlots,
  computeLocalBestSlot,
  computeLocalReplan,
  addMinutesToTime,
  type BestSlotParams,
  type ReplanParams,
} from '../services/aiScheduler.ts';
import type { RoutineModel } from '../types/energy.ts';

const mockRoutine: RoutineModel = {
  wakeTime: '06:30',
  sleepTime: '22:30',
  peakStart: '08:30',
  peakEnd: '11:00',
  slumpStart: '13:00',
  slumpEnd: '15:30',
  secondWindStart: '16:30',
  secondWindEnd: '18:00',
  caffeineCutoff: '14:00',
  windDownTime: '21:30',
  targetSleepHours: 8,
  selected_boosters: ['CAFFEINE', 'SUNLIGHT'],
};

test('AIScheduler: addMinutesToTime correctly rolls over hours and minutes', () => {
  assert.equal(addMinutesToTime('08:30', 45), '09:15');
  assert.equal(addMinutesToTime('09:45', 30), '10:15');
  assert.equal(addMinutesToTime('23:30', 45), '00:15');
});

test('AIScheduler: minimizeRoutineContext removes raw biometrics and keeps only derived circadian windows', () => {
  const minimized = minimizeRoutineContext(mockRoutine);

  // Must include derived window boundaries
  assert.equal(minimized.wakeTime, '06:30');
  assert.equal(minimized.sleepTime, '22:30');
  assert.ok(minimized.morningPeak.start);
  assert.ok(minimized.morningPeak.end);
  assert.ok(minimized.slump.start);
  assert.ok(minimized.slump.end);
  assert.ok(minimized.secondWind.start);
  assert.ok(minimized.secondWind.end);

  // Must NEVER include raw biometric fields
  assert.equal((minimized as any).hrvMs, undefined);
  assert.equal((minimized as any).restingHrBpm, undefined);
  assert.equal((minimized as any).sleepHours, undefined);
});

test('AIScheduler: minimizeTaskSlots sanitizes titles and strips sensitive payload data', () => {
  const sensitiveTasks = [
    {
      title: 'Discuss confidential M&A deck with investors and founders in secret room',
      startTime: '09:00',
      endTime: '10:00',
      category: 'deep_work',
      privateNotes: 'Very sensitive company secrets',
      attendeeEmails: ['ceo@example.com'],
    },
  ];

  const minimized = minimizeTaskSlots(sensitiveTasks);
  assert.equal(minimized.length, 1);
  assert.equal(minimized[0].title, 'Discuss confidential M&A deck with investors and founders in secret room');
  assert.equal(minimized[0].startTime, '09:00');
  assert.equal(minimized[0].endTime, '10:00');
  assert.equal(minimized[0].category, 'deep_work');
  assert.equal((minimized[0] as any).privateNotes, undefined);
  assert.equal((minimized[0] as any).attendeeEmails, undefined);
});

test('AIScheduler: computeLocalBestSlot places deep work into morning peak window', () => {
  const params: BestSlotParams = {
    taskTitle: 'Write System Architecture Spec',
    category: 'deep_work',
    durationMinutes: 45,
    currentDate: '2026-11-25',
    nowMinutes: 0,
    timeZone: 'UTC',
    routine: mockRoutine,
  };

  const result = computeLocalBestSlot(params);
  assert.ok(
    result.suggested_start_time >= '08:30' && result.suggested_start_time <= '11:00',
    `Expected deep work inside morning peak [08:30, 11:00], got ${result.suggested_start_time}`
  );
  assert.equal(result.suggested_end_time, addMinutesToTime(result.suggested_start_time, 45));
  assert.equal(result.source, 'offline');
  assert.ok(result.reason.includes('inside peak'));
  assert.ok(result.reason.includes('Offline schedule'));
});

test('AIScheduler: computeLocalBestSlot places administration tasks into post-lunch slump', () => {
  const params: BestSlotParams = {
    taskTitle: 'Process email backlog and expense receipts',
    category: 'administration',
    durationMinutes: 30,
    currentDate: '2026-11-25',
    nowMinutes: 0,
    timeZone: 'UTC',
    routine: mockRoutine,
  };

  const result = computeLocalBestSlot(params);
  assert.ok(
    result.suggested_start_time >= '13:00' && result.suggested_start_time <= '14:30',
    `Expected admin inside afternoon slump [13:00, 14:30], got ${result.suggested_start_time}`
  );
  assert.equal(result.suggested_end_time, addMinutesToTime(result.suggested_start_time, 30));
  assert.equal(result.source, 'offline');
  assert.ok(result.reason.includes('low energy slump'));
  assert.ok(result.reason.includes('Offline schedule'));
});

test('AIScheduler: computeLocalBestSlot places creative work into second-wind peak', () => {
  const params: BestSlotParams = {
    taskTitle: 'Brand concept design & wireframing',
    category: 'creative_work',
    durationMinutes: 60,
    currentDate: '2026-11-25',
    nowMinutes: 0,
    timeZone: 'UTC',
    routine: mockRoutine,
  };

  const result = computeLocalBestSlot(params);
  assert.equal(result.suggested_start_time, '16:30');
  assert.equal(result.suggested_end_time, '17:30');
  assert.equal(result.source, 'offline');
  assert.ok(result.reason.includes('second-wind peak'));
  assert.ok(result.reason.includes('Offline schedule'));
});

test('AIScheduler: computeLocalReplan generates non-overlapping shifted task proposals with clear indicators', () => {
  const replanParams: ReplanParams = {
    triggerReason: 'Client call ran 30 minutes over',
    overdueMinutes: 30,
    currentDate: '2026-11-25',
    nowMinutes: 12 * 60,
    timeZone: 'UTC',
    routine: mockRoutine,
    remainingSchedule: [
      {
        id: 'task-1',
        title: 'Inbox and admin',
        scheduledStartTime: '2026-11-25T12:15:00.000Z',
        durationMinutes: 30,
        category: 'administration',
      },
      {
        id: 'task-2',
        title: 'Brand wireframing',
        scheduledStartTime: '2026-11-25T13:00:00.000Z',
        durationMinutes: 60,
        category: 'creative_work',
      },
    ],
  };

  const replanResult = computeLocalReplan(replanParams);
  assert.equal(replanResult.headline, 'Client call ran 30 minutes over');
  assert.equal(replanResult.source, 'offline');
  assert.ok(replanResult.overdueText.includes('30 min over'));
  assert.ok(replanResult.overdueText.includes('Offline schedule'));
  assert.equal(replanResult.suggested_changes.length, 2);

  const [adminChange, creativeChange] = replanResult.suggested_changes;
  assert.equal(adminChange.taskId, 'task-1');
  assert.ok(
    adminChange.newStartTime >= '13:00' && adminChange.newStartTime <= '14:30',
    `Expected admin shifted into slump [13:00, 14:30], got ${adminChange.newStartTime}`
  );
  assert.equal(adminChange.indicator, 'slump');

  assert.equal(creativeChange.taskId, 'task-2');
  assert.equal(creativeChange.newStartTime, '16:30');
  assert.equal(creativeChange.indicator, 'secondWind');
});

