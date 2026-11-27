import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeekDaysSummary,
  formatPlannedTasksCount,
} from '../utils/weekSchedule.ts';
import type { Task } from '../types/task.ts';
import type { TimetableClassSeries } from '../utils/timetableParser.ts';

function makeTask(partial: Partial<Task> & { id: string; title: string }): Task {
  return {
    userId: 'u1',
    priority: 'medium',
    requiredEnergy: 'medium',
    estimatedDurationMinutes: 45,
    durationMinutes: 45,
    category: 'deep_work',
    taskCategory: 'deep_work',
    isCompleted: false,
    labelIds: [],
    createdAt: '2026-11-27T00:00:00.000Z',
    updatedAt: '2026-11-27T00:00:00.000Z',
    ...partial,
  };
}

test('Phase 6: Week builder returns 7 days merging tasks and timetable classes chronologically', () => {
  const tz = 'Asia/Kolkata';
  const todayStr = '2026-11-27'; // Friday
  const tasks: Task[] = [
    makeTask({
      id: 't1',
      title: 'Evening run',
      scheduledStartTime: '2026-11-27T12:30:00.000Z', // 18:00 IST
      scheduledEndTime: '2026-11-27T13:15:00.000Z',
      durationMinutes: 45,
    }),
    makeTask({
      id: 't2',
      title: 'Morning writing',
      scheduledStartTime: '2026-11-27T02:30:00.000Z', // 08:00 IST
      scheduledEndTime: '2026-11-27T03:30:00.000Z',
      durationMinutes: 60,
    }),
    makeTask({
      id: 't-done',
      title: 'Done item',
      scheduledStartTime: '2026-11-27T04:00:00.000Z',
      isCompleted: true,
    }),
  ];
  const classes: TimetableClassSeries[] = [
    {
      id: 'cls-1',
      seriesId: 's1',
      title: 'Algorithms Lecture',
      dayOfWeek: 5, // Friday
      startTime: '10:00',
      endTime: '11:00',
      location: 'Hall A',
      semesterStart: '2026-08-01',
      semesterEnd: '2026-12-20',
      timeZone: tz,
      skippedDates: [],
      exceptions: {},
    },
  ];

  const days = buildWeekDaysSummary({
    todayStr,
    tasks,
    calendarEvents: [],
    timetableClasses: classes,
    timeZone: tz,
  });

  assert.equal(days.length, 7);
  assert.equal(days[0].isToday, true);
  assert.equal(days[0].taskCount, 2);
  assert.equal(days[0].classCount, 1);
  assert.deepEqual(
    days[0].items.map((i) => `${i.startTime} ${i.kind}:${i.title}`),
    [
      '08:00 task:Morning writing',
      '10:00 class:Algorithms Lecture',
      '18:00 task:Evening run',
    ]
  );
  assert.equal(days[0].items[1].categoryLabel, 'Class');
  assert.equal(days[0].items[1].location, 'Hall A');
  assert.equal(formatPlannedTasksCount(days[0].taskCount), '2 tasks planned');
  assert.equal(formatPlannedTasksCount(0), 'No tasks planned');
});

test('Phase 6: Week builder projects weekdays repeating tasks onto Mon-Fri only', () => {
  const tz = 'UTC';
  const todayStr = '2026-11-27'; // Friday
  const tasks: Task[] = [
    makeTask({
      id: 't-rep',
      title: 'Standup notes',
      scheduledStartTime: '2026-11-27T09:00:00.000Z',
      scheduledEndTime: '2026-11-27T09:15:00.000Z',
      durationMinutes: 15,
      repeatRule: 'weekdays',
    }),
  ];

  const days = buildWeekDaysSummary({
    todayStr,
    tasks,
    calendarEvents: [],
    timetableClasses: [],
    timeZone: tz,
  });

  // Fri=1, Sat=0, Sun=0, Mon=1, Tue=1, Wed=1, Thu=1
  assert.deepEqual(
    days.map((d) => d.taskCount),
    [1, 0, 0, 1, 1, 1, 1]
  );
});
