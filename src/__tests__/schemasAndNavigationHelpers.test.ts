import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BestSlotRequestSchema,
  ReplanRequestSchema,
  AskOutputSchema,
  DEFAULT_PRIMARY_MODEL,
  DEFAULT_FALLBACK_MODELS,
  resolveModelOrder,
  executeWithModelFallback,
} from '../utils/aiSchemas.ts';
import {
  isHourInWindow,
  calculateCircadianPhases,
  energy,
  computeDeterministicReplan,
} from '../engine/circadianEngine.ts';
import {
  utcIsoToLocalParts,
  zonedDateTimeToUtcIso,
  getLocalDayUtcBounds,
  decimalHourToTime,
} from '../utils/timezone.ts';
import type { RoutineModel } from '../types/energy.ts';

const NIGHT_OWL_ROUTINE: RoutineModel = {
  id: 'night-owl-1',
  wakeTime: '11:00',
  sleepTime: '03:00',
  windDownTime: '02:00',
  caffeineCutoff: '19:00',
  chronotype: 'NIGHT_OWL',
  peakStart: '14:00',
  peakEnd: '18:00',
  slumpStart: '19:00',
  slumpEnd: '20:30',
  secondWindStart: '22:30',
  secondWindEnd: '01:00',
};

const MODERATE_ROUTINE: RoutineModel = {
  id: 'moderate-1',
  wakeTime: '06:30',
  sleepTime: '22:30',
  windDownTime: '21:30',
  caffeineCutoff: '14:00',
  chronotype: 'MODERATE',
  peakStart: '08:30',
  peakEnd: '11:30',
  slumpStart: '13:00',
  slumpEnd: '15:00',
  secondWindStart: '16:30',
  secondWindEnd: '18:30',
};

test('Circadian Engine: isHourInWindow wraps cleanly across midnight for Night Owls', () => {
  assert.equal(isHourInWindow(23.5, 22.5, 1.0), true);
  assert.equal(isHourInWindow(0.5, 22.5, 1.0), true);
  assert.equal(isHourInWindow(22.5, 22.5, 1.0), true);
  assert.equal(isHourInWindow(1.0, 22.5, 1.0), false);
  assert.equal(isHourInWindow(15.0, 22.5, 1.0), false);

  const phases = calculateCircadianPhases(NIGHT_OWL_ROUTINE);
  assert.match(phases.melatoninOnset.start, /^\d{2}:\d{2}$/);
  assert.match(phases.sleepWindow.start, /^\d{2}:\d{2}$/);

  for (const h of [0, 2, 3, 11, 16, 23.5]) {
    const point = energy(h, NIGHT_OWL_ROUTINE, []);
    assert.ok(point.baselineScore >= 0 && point.baselineScore <= 100);
    assert.ok(point.boostedScore >= 0 && point.boostedScore <= 100);
  }
});

test('Timezone Utils: Google Calendar Z timestamps resolve accurately across DST & rollovers', () => {
  const summerEdt = utcIsoToLocalParts('2026-07-15T18:30:00Z', 'America/New_York');
  assert.ok(summerEdt);
  assert.equal(summerEdt.dateStr, '2026-07-15');
  assert.equal(summerEdt.hhmm, '14:30');

  const winterEst = utcIsoToLocalParts('2026-01-15T18:30:00Z', 'America/New_York');
  assert.ok(winterEst);
  assert.equal(winterEst.dateStr, '2026-01-15');
  assert.equal(winterEst.hhmm, '13:30');

  // Late evening local NY event crosses midnight in UTC
  const lateNy = utcIsoToLocalParts('2026-07-16T02:00:00Z', 'America/New_York');
  assert.ok(lateNy);
  assert.equal(lateNy.dateStr, '2026-07-15');
  assert.equal(lateNy.hhmm, '22:00');

  // DST Spring-Forward 23h day in New York (2026-03-08)
  const springBounds = getLocalDayUtcBounds('2026-03-08', 'America/New_York');
  const springHours =
    (new Date(springBounds.endUtcIso).getTime() + 1 - new Date(springBounds.startUtcIso).getTime()) /
    3_600_000;
  assert.equal(springHours, 23);

  // DST Fall-Back 25h day in New York (2026-11-01)
  const fallBounds = getLocalDayUtcBounds('2026-11-01', 'America/New_York');
  const fallHours =
    (new Date(fallBounds.endUtcIso).getTime() + 1 - new Date(fallBounds.startUtcIso).getTime()) /
    3_600_000;
  assert.equal(fallHours, 25);

  // Round-trip zonedDateTimeToUtcIso -> utcIsoToLocalParts preserves wall clock
  const iso = zonedDateTimeToUtcIso('2026-11-25', '08:30', 'America/New_York');
  const roundTrip = utcIsoToLocalParts(iso, 'America/New_York');
  assert.equal(roundTrip?.dateStr, '2026-11-25');
  assert.equal(roundTrip?.hhmm, '08:30');
});

test('Timezone Utils: decimalHourToTime never emits :60 and repairs legacy double-T timestamps', () => {
  assert.equal(decimalHourToTime(8.9999), '09:00');
  assert.equal(decimalHourToTime(23.9999), '00:00');

  const repaired = utcIsoToLocalParts('2026-11-25T09:10:00T14:45:00', 'UTC');
  assert.ok(repaired);
  assert.equal(repaired.dateStr, '2026-11-25');
  assert.equal(repaired.hhmm, '14:45');
});

test('Replan Engine: returns empty changes when no active tasks remain and dodges locked Google Calendar events', () => {
  const emptyRes = computeDeterministicReplan({
    triggerReason: 'Nothing pending',
    overdueMinutes: 30,
    currentDate: '2026-11-25',
    nowMinutes: 12 * 60,
    routine: MODERATE_ROUTINE,
    remainingSchedule: [{ id: 'done-1', title: 'Finished', durationMinutes: 30, isCompleted: true }],
    timeZone: 'UTC',
  });
  assert.equal(emptyRes.suggested_changes.length, 0);

  // Lock 13:00-14:00 (slump) so admin task shifts cleanly around Google Calendar meeting
  const lockedRes = computeDeterministicReplan({
    triggerReason: 'Afternoon sync moved',
    overdueMinutes: 30,
    currentDate: '2026-11-25',
    nowMinutes: 12 * 60,
    routine: MODERATE_ROUTINE,
    remainingSchedule: [
      {
        id: 'task-admin',
        title: 'Clear expense approvals',
        scheduledStartTime: '2026-11-25T12:15:00Z',
        durationMinutes: 30,
        category: 'administration',
      },
      {
        id: 'task-deep',
        title: 'API security review',
        scheduledStartTime: '2026-11-25T12:45:00Z',
        durationMinutes: 60,
        category: 'deep_work',
      },
    ],
    lockedEvents: [
      {
        title: 'Google Calendar: Client Sync',
        startTime: '2026-11-25T13:00:00Z',
        endTime: '2026-11-25T14:00:00Z',
      },
    ],
    timeZone: 'UTC',
  });

  assert.equal(lockedRes.suggested_changes.length, 2);
  const adminNew = lockedRes.suggested_changes[0].newStartTime;
  const deepNew = lockedRes.suggested_changes[1].newStartTime;
  assert.notEqual(adminNew, '13:00');
  assert.notEqual(adminNew, '13:30');
  assert.notEqual(deepNew, adminNew);
});

test('AI Schemas: 2026 fallback model resolution cascades on 404/503 with header auth only', async () => {
  const order = resolveModelOrder();
  assert.equal(order[0], DEFAULT_PRIMARY_MODEL);
  assert.deepEqual(order.slice(1), [...DEFAULT_FALLBACK_MODELS]);
  assert.deepEqual([...DEFAULT_FALLBACK_MODELS], [
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite',
  ]);

  const attempts: string[] = [];
  const res = await executeWithModelFallback(
    ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
    'test-secret-do-not-leak',
    { contents: [] },
    async (url, init) => {
      assert.ok(!url.includes('key='), 'API key must never appear in query string');
      assert.equal(init.headers['x-goog-api-key'], 'test-secret-do-not-leak');
      attempts.push(url);
      if (url.includes('gemini-3.8-flash')) {
        return { ok: false, status: 404, text: async () => 'Model not found', json: async () => ({}) };
      }
      if (url.includes('gemini-3.6-flash')) {
        return { ok: false, status: 503, text: async () => 'Service unavailable', json: async () => ({}) };
      }
      return { ok: true, status: 200, text: async () => '{"ok":true}', json: async () => ({ ok: true }) };
    }
  );

  assert.equal(res.successfulModel, 'gemini-3.5-flash-lite');
  assert.equal(attempts.length, 3);

  // Inbound bounds enforcement
  const invalidDur = BestSlotRequestSchema.safeParse({
    action: 'best_slot',
    taskTitle: 'Too long task',
    category: 'deep_work',
    durationMinutes: 999,
    derivedRoutine: {
      morningPeak: { start: '08:30', end: '11:30' },
      slump: { start: '13:00', end: '15:00' },
      secondWind: { start: '16:30', end: '18:30' },
    },
  });
  assert.equal(invalidDur.success, false);

  const validReplan = ReplanRequestSchema.safeParse({
    action: 'replan',
    triggerReason: 'Meeting ran long',
    overdueMinutes: 30,
    derivedRoutine: {
      morningPeak: { start: '08:30', end: '11:30' },
      slump: { start: '13:00', end: '15:00' },
      secondWind: { start: '16:30', end: '18:30' },
    },
    remainingSchedule: [{ id: 't1', title: 'Write spec', durationMinutes: 45 }],
  });
  assert.equal(validReplan.success, true);

  const validAsk = AskOutputSchema.safeParse({
    actionType: 'GENERAL_ADVICE',
    message: 'Your cortisol peak starts around 08:30.',
  });
  assert.equal(validAsk.success, true);
});
