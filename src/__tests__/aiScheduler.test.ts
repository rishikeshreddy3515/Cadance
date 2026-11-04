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
    routine: mockRoutine,
  };

  const result = computeLocalBestSlot(params);
  assert.equal(result.suggested_start_time, '08:30');
  assert.equal(result.suggested_end_time, '09:15');
  assert.equal(result.reason, 'inside peak');
});

test('AIScheduler: computeLocalBestSlot places administration tasks into post-lunch slump', () => {
  const params: BestSlotParams = {
    taskTitle: 'Process email backlog and expense receipts',
    category: 'administration',
    durationMinutes: 30,
    routine: mockRoutine,
  };

  const result = computeLocalBestSlot(params);
  assert.equal(result.suggested_start_time, '13:00');
  assert.equal(result.suggested_end_time, '13:30');
  assert.equal(result.reason, 'low energy slump');
});

test('AIScheduler: computeLocalBestSlot places creative work into second-wind peak', () => {
  const params: BestSlotParams = {
    taskTitle: 'Brand concept design & wireframing',
    category: 'creative_work',
    durationMinutes: 60,
    routine: mockRoutine,
  };

  const result = computeLocalBestSlot(params);
  assert.equal(result.suggested_start_time, '16:30');
  assert.equal(result.suggested_end_time, '17:30');
  assert.equal(result.reason, 'second-wind peak');
});

test('AIScheduler: computeLocalReplan generates shifted task proposals with clear indicators', () => {
  const replanParams: ReplanParams = {
    triggerReason: 'Client call ran 30 minutes over',
    overdueMinutes: 30,
    routine: mockRoutine,
    remainingSchedule: [
      {
        id: 'task-1',
        title: 'Inbox and admin',
        scheduledStartTime: '13:30',
        durationMinutes: 30,
        category: 'administration',
      },
    ],
  };

  const replanResult = computeLocalReplan(replanParams);
  assert.equal(replanResult.headline, 'Client call ran 30 minutes over');
  assert.equal(replanResult.overdueText, '30 min over');
  assert.ok(replanResult.suggested_changes.length >= 2);
  assert.equal(replanResult.suggested_changes[0].indicator, 'slump');
});

test('AIScheduler: invokeAiScheduleEdgeFunction bypasses guest accounts and returns null', async () => {
  const mockGuestClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'guest_token',
            user: { id: 'guest-user-12345' },
          },
        },
      }),
    },
    functions: {
      invoke: async () => {
        throw new Error('Should not be called for guest');
      },
    },
  };

  const { invokeAiScheduleEdgeFunction } = await import('../services/aiScheduler.ts');
  const res = await invokeAiScheduleEdgeFunction({ action: 'best_slot' }, 1, 1000, mockGuestClient);
  assert.equal(res, null, 'Guest user must bypass remote AI and return null for local fallback');
});

test('AIScheduler: invokeAiScheduleEdgeFunction returns data on successful edge call', async () => {
  const mockAuthClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'valid_jwt_token',
            user: { id: 'user-abc-123' },
          },
        },
      }),
    },
    functions: {
      invoke: async (fnName: string, options: any) => {
        assert.equal(fnName, 'ai-schedule');
        return {
          data: {
            success: true,
            data: {
              suggested_start_time: '09:00',
              suggested_end_time: '10:30',
              reason: 'Optimal morning cortisol focus peak',
            },
          },
          error: null,
        };
      },
    },
  };

  const { invokeAiScheduleEdgeFunction } = await import('../services/aiScheduler.ts');
  const res = await invokeAiScheduleEdgeFunction<any>({ action: 'best_slot' }, 0, 1000, mockAuthClient);
  assert.ok(res);
  assert.equal(res.suggested_start_time, '09:00');
  assert.equal(res.reason, 'Optimal morning cortisol focus peak');
});

test('AIScheduler: invokeAiScheduleEdgeFunction handles retries and gracefully falls back to null on failure', async () => {
  let callCount = 0;
  const mockFailingClient = {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'valid_jwt_token',
            user: { id: 'user-abc-123' },
          },
        },
      }),
    },
    functions: {
      invoke: async () => {
        callCount++;
        return {
          data: null,
          error: { message: 'Internal Server Error' },
        };
      },
    },
  };

  const { invokeAiScheduleEdgeFunction } = await import('../services/aiScheduler.ts');
  const res = await invokeAiScheduleEdgeFunction<any>({ action: 'best_slot' }, 1, 1000, mockFailingClient);
  assert.equal(res, null, 'Must return null on failure');
  assert.equal(callCount, 2, 'Must attempt initial call + 1 retry');
});
