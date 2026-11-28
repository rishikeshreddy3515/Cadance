import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTodayAgenda,
  buildTodayHeadline,
  formatTimeUntilStart,
  getPlainEnergyWhySentence,
  getTimeGreeting,
} from '../utils/todaySummary.ts';
import type { RoutineModel } from '../types/energy.ts';
import type { Task } from '../types/task.ts';

const ROUTINE: RoutineModel = {
  id: 'r1',
  wakeTime: '08:00',
  sleepTime: '00:30',
  chronotype: 'MODERATE',
};

test('Phase 3: time greeting and countdown format clearly in plain English', () => {
  assert.equal(getTimeGreeting(9.5), 'Good morning');
  assert.equal(getTimeGreeting(14.0), 'Good afternoon');
  assert.equal(getTimeGreeting(19.5), 'Good evening');

  assert.equal(formatTimeUntilStart(600, 600, true), 'Starting now');
  assert.equal(formatTimeUntilStart(625, 600, true), 'In 25 min');
  assert.equal(formatTimeUntilStart(690, 600, true), 'In 1h 30m');
  assert.equal(formatTimeUntilStart(540, 600, true), 'Scheduled for 09:00');
});

test('Phase 3: why explanation uses plain language for current circadian phase', () => {
  const slumpMsg = getPlainEnergyWhySentence(15.0, ROUTINE, [], null, true);
  assert.match(slumpMsg, /dips/);
  const peakMsg = getPlainEnergyWhySentence(11.0, ROUTINE, [], null, true);
  assert.match(peakMsg, /highest/);
});

test('Phase 3: Today agenda picks first task as Up next and sorts Later today cleanly', () => {
  const tasks: Task[] = [
    {
      id: 't1',
      userId: 'u1',
      title: 'Morning brief',
      priority: 'medium',
      requiredEnergy: 'medium',
      estimatedDurationMinutes: 30,
      isCompleted: false,
      labelIds: [],
      category: 'administration',
      taskCategory: 'administration',
      scheduledStartTime: '2026-11-27T04:30:00Z',
      scheduledEndTime: '2026-11-27T05:00:00Z',
      createdAt: '2026-11-27T00:00:00Z',
      updatedAt: '2026-11-27T00:00:00Z',
    },
    {
      id: 't2',
      userId: 'u1',
      title: 'Deep design doc',
      priority: 'high',
      requiredEnergy: 'high',
      estimatedDurationMinutes: 60,
      isCompleted: false,
      labelIds: [],
      category: 'deep_work',
      taskCategory: 'deep_work',
      scheduledStartTime: '2026-11-27T06:00:00Z',
      scheduledEndTime: '2026-11-27T07:00:00Z',
      createdAt: '2026-11-27T00:00:00Z',
      updatedAt: '2026-11-27T00:00:00Z',
    },
  ];

  const agenda = buildTodayAgenda({
    tasks,
    events: [
      {
        id: 'tt-class-1',
        title: 'Linear Algebra',
        startTime: '2026-11-27T05:15:00Z',
        endTime: '2026-11-27T06:00:00Z',
        metadata: { timetableClassId: 'c1', occurrenceDate: '2026-11-27' },
      },
    ],
    todayStr: '2026-11-27',
    timeZone: 'Asia/Kolkata',
  });

  assert.equal(agenda.upNextTask?.title, 'Morning brief');
  assert.equal(agenda.laterToday.length, 2);
  assert.equal(agenda.laterToday[0].title, 'Linear Algebra');
  assert.equal(agenda.laterToday[1].title, 'Deep design doc');
});

test('Today headline states remaining tasks and the next energy fact in bold', () => {
  const text = (segs: { text: string }[]) => segs.map((s) => s.text).join('');
  const bold = (segs: { text: string; bold?: boolean }[]) => segs.filter((s) => s.bold).map((s) => s.text);

  const peak = buildTodayHeadline({ remainingTaskCount: 3, hour: 11, routine: ROUTINE, use24Hour: true });
  assert.equal(text(peak), 'You have 3 tasks left, and this is your best focus until 13:30.');
  assert.deepEqual(bold(peak), ['3 tasks', 'best focus', '13:30']);

  const warmup = buildTodayHeadline({ remainingTaskCount: 1, hour: 8.5, routine: ROUTINE, use24Hour: true });
  assert.equal(text(warmup), 'You have 1 task left. Best focus at 10:30.');

  const slump = buildTodayHeadline({ remainingTaskCount: 0, hour: 15, routine: ROUTINE, use24Hour: true });
  assert.equal(text(slump), 'Nothing left on today. Energy dips until 16:30.');
});
