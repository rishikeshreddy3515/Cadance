import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalDateString,
  getLocalTimeParts,
  zonedDateTimeToUtcIso,
  utcIsoToLocalParts,
  decimalHourToTime,
  addMinutesToTime,
  getLocalDayUtcBounds,
  shiftDateString,
} from '../utils/timezone.ts';
import {
  calculateCircadianPhases,
  energy,
  compute24HourEnergyCurve,
  sampleEnergyWavePoints,
  getCircadianStatusBanner,
  findBestSlot,
  computeDeterministicReplan,
} from '../engine/circadianEngine.ts';
import type { RoutineModel, DailyBiometrics } from '../types/energy.ts';

const baseRoutine: RoutineModel = {
  id: 'r-1',
  wakeTime: '06:30',
  sleepTime: '22:30',
  chronotype: 'MODERATE',
  targetSleepHours: 8,
};

// ============================================================================
// 1. Timezone & DST Handling Tests
// ============================================================================

test('Timezone: decimalHourToTime rounds minutes first to avoid :60 overflow', () => {
  assert.equal(decimalHourToTime(9.9999), '10:00');
  assert.equal(decimalHourToTime(23.999), '00:00');
  assert.equal(decimalHourToTime(-1.5), '22:30');
  assert.equal(addMinutesToTime('23:45', 30), '00:15');
});

test('Timezone: zonedDateTimeToUtcIso and utcIsoToLocalParts round-trip across standard & DST transitions', () => {
  // India Standard Time (+05:30, no DST): 2026-11-25 09:30 -> 2026-11-25T04:00:00.000Z
  const istUtc = zonedDateTimeToUtcIso('2026-11-25', '09:30', 'Asia/Kolkata');
  assert.equal(istUtc, '2026-11-25T04:00:00.000Z');
  const istBack = utcIsoToLocalParts(istUtc, 'Asia/Kolkata');
  assert.equal(istBack?.dateStr, '2026-11-25');
  assert.equal(istBack?.hhmm, '09:30');

  // US Eastern Winter (EST, UTC-5): 2026-11-25 09:30 -> 14:30Z
  const estUtc = zonedDateTimeToUtcIso('2026-11-25', '09:30', 'America/New_York');
  assert.equal(estUtc, '2026-11-25T14:30:00.000Z');

  // US Eastern Summer (EDT, UTC-4): 2026-07-15 09:30 -> 13:30Z
  const edtUtc = zonedDateTimeToUtcIso('2026-07-15', '09:30', 'America/New_York');
  assert.equal(edtUtc, '2026-07-15T13:30:00.000Z');
  const edtBack = utcIsoToLocalParts(edtUtc, 'America/New_York');
  assert.equal(edtBack?.dateStr, '2026-07-15');
  assert.equal(edtBack?.hhmm, '09:30');
});

test('Timezone: getLocalDateString prevents UTC off-by-one day bug past midnight local', () => {
  // 2026-11-25T19:00:00Z is already 2026-11-26 00:30 in Asia/Kolkata (+05:30)
  const instant = new Date('2026-11-25T19:00:00.000Z');
  assert.equal(getLocalDateString(instant, 'UTC'), '2026-11-25');
  assert.equal(getLocalDateString(instant, 'Asia/Kolkata'), '2026-11-26');
  const parts = getLocalTimeParts(instant, 'Asia/Kolkata');
  assert.equal(parts.hhmm, '00:30');
});

test('Timezone: getLocalDayUtcBounds spans full local day cleanly', () => {
  const bounds = getLocalDayUtcBounds('2026-11-25', 'Asia/Kolkata');
  assert.equal(bounds.startUtcIso, '2026-11-24T18:30:00.000Z');
  assert.equal(bounds.endUtcIso, '2026-11-25T18:29:59.999Z');
  assert.equal(shiftDateString('2026-11-30', 1), '2026-12-01');

  // Australia/Lord_Howe (+10:30 winter / +11:00 summer, 30-min DST transitions)
  const lhSpringBounds = getLocalDayUtcBounds('2026-10-04', 'Australia/Lord_Howe');
  const lhSpringHours =
    (new Date(lhSpringBounds.endUtcIso).getTime() + 1 - new Date(lhSpringBounds.startUtcIso).getTime()) /
    3_600_000;
  assert.equal(lhSpringHours, 23.5);

  const lhFallBounds = getLocalDayUtcBounds('2026-04-05', 'Australia/Lord_Howe');
  const lhFallHours =
    (new Date(lhFallBounds.endUtcIso).getTime() + 1 - new Date(lhFallBounds.startUtcIso).getTime()) /
    3_600_000;
  assert.equal(lhFallHours, 24.5);

  const lhRoundTrip = utcIsoToLocalParts(
    zonedDateTimeToUtcIso('2026-10-10', '09:30', 'Australia/Lord_Howe'),
    'Australia/Lord_Howe'
  );
  assert.equal(lhRoundTrip?.hhmm, '09:30');
});

test('Timezone: utcIsoToLocalParts repairs legacy malformed double-T timestamps gracefully', () => {
  const repaired = utcIsoToLocalParts('2026-11-25T09:10:00T08:30:00', 'UTC');
  assert.equal(repaired?.dateStr, '2026-11-25');
  assert.equal(repaired?.hhmm, '08:30');
});

// ============================================================================
// 2. Unified Circadian Energy Engine Tests
// ============================================================================

test('CircadianEngine: calculateCircadianPhases honors chronotype offsets', () => {
  const early = calculateCircadianPhases({ ...baseRoutine, chronotype: 'EARLY_BIRD' });
  const owl = calculateCircadianPhases({ ...baseRoutine, chronotype: 'NIGHT_OWL' });
  assert.equal(early.morningPeakFocus.start, '08:30');
  assert.equal(early.morningPeakFocus.end, '11:00');
  assert.equal(owl.morningPeakFocus.start, '13:00'); // wake 06:30 + 6.5h
  assert.equal(owl.morningPeakFocus.end, '17:00');   // wake 06:30 + 10.5h
});

test('CircadianEngine: energy() single source of truth matches 24h curve and chart sampling', () => {
  const pointEval = energy(10.0, baseRoutine);
  const curve = compute24HourEnergyCurve(baseRoutine, [], null, 0.5);
  const matchingPt = curve.find((p) => Math.abs(p.hour - 10.0) < 0.01);
  assert.ok(matchingPt);
  assert.equal(matchingPt.boostedScore, pointEval.boostedScore);

  const wavePts = sampleEnergyWavePoints(baseRoutine, 6, 22, 33);
  const waveAt10 = wavePts.find((p) => Math.abs(p.hour - 10.0) < 0.01);
  assert.ok(waveAt10);
  assert.equal(waveAt10.score, pointEval.boostedScore);

  // Morning peak must exceed post-lunch slump, and waking peak must exceed sleep floor
  const peakEnergy = energy(10.0, baseRoutine).baselineScore;
  const slumpEnergy = energy(14.0, baseRoutine).baselineScore;
  const sleepEnergy = energy(2.0, baseRoutine).baselineScore;
  assert.ok(peakEnergy > slumpEnergy, `Expected peak (${peakEnergy}) > slump (${slumpEnergy})`);
  assert.ok(slumpEnergy > sleepEnergy, `Expected slump (${slumpEnergy}) > sleep (${sleepEnergy})`);
});

test('CircadianEngine: only measured biometrics affect energy curve (never unavailable)', () => {
  const unavailableBio: DailyBiometrics = {
    date: '2026-11-25',
    sleepHours: 5.0,
    hrvMs: 30,
    restingHrBpm: 80,
    readinessScore: 45,
    source: 'unavailable',
  };
  const lowMeasuredBio: DailyBiometrics = {
    ...unavailableBio,
    source: 'measured',
  };

  const baselineScore = energy(10.0, baseRoutine, [], null).baselineScore;
  const unavailableScore = energy(10.0, baseRoutine, [], unavailableBio).baselineScore;
  const measuredLowScore = energy(10.0, baseRoutine, [], lowMeasuredBio).baselineScore;

  assert.equal(unavailableScore, baselineScore, 'Unavailable biometrics must not mutate energy');
  assert.ok(measuredLowScore < baselineScore, 'Low measured readiness must lower peak energy estimate');
});

test('CircadianEngine: status banner identifies Night Owl peak vs slump accurately', () => {
  const owlRoutine: RoutineModel = { ...baseRoutine, chronotype: 'NIGHT_OWL' };
  const banner = getCircadianStatusBanner(14.5, owlRoutine);
  assert.equal(banner.badge, 'Best focus time');
});

test('CircadianEngine: findBestSlot avoids occupied slots and chooses aligned free gap', () => {
  const busySlots = [
    {
      title: 'Deep Focus Block',
      startTime: '2026-11-25T09:00:00',
      endTime: '2026-11-25T10:30:00',
      durationMinutes: 90,
    },
  ];

  const slot = findBestSlot({
    taskTitle: 'Architecture Design',
    category: 'deep_work',
    durationMinutes: 60,
    currentDate: '2026-11-25',
    nowMinutes: 8 * 60, // 08:00 local
    routine: baseRoutine,
    existingSlots: busySlots,
    timeZone: 'UTC',
  });

  assert.equal(slot.hasConflictWarning, false);
  // Must NOT overlap 09:00-10:30 -> picks 10:30 (still inside peak end 12:00)
  assert.equal(slot.suggested_start_time, '10:30');
  assert.equal(slot.suggested_end_time, '11:30');
});

test('CircadianEngine: computeDeterministicReplan reschedules actual remaining tasks without collision', () => {
  const replan = computeDeterministicReplan({
    triggerReason: 'Standup ran 30m over',
    overdueMinutes: 30,
    currentDate: '2026-11-25',
    nowMinutes: 12 * 60 + 30, // 12:30
    routine: baseRoutine,
    remainingSchedule: [
      { id: 't1', title: 'Inbox cleanup', category: 'administration', scheduledStartTime: '2026-11-25T13:00:00', durationMinutes: 30 },
      { id: 't2', title: 'Write RFC', category: 'deep_work', scheduledStartTime: '2026-11-25T13:30:00', durationMinutes: 60 },
    ],
    timeZone: 'UTC',
  });

  assert.equal(replan.suggested_changes.length, 2);
  const t1 = replan.suggested_changes.find((c) => c.taskId === 't1');
  const t2 = replan.suggested_changes.find((c) => c.taskId === 't2');
  assert.ok(t1 && t2);
  assert.notEqual(t1.newStartTime, t2.newStartTime);
  // t1 is admin -> placed around postprandial dip (13:00+), t2 is deep work -> placed in afternoon rebound peak (16:00+)
  assert.ok(t2.newStartTime >= '15:30', `Expected deep work shifted to rebound peak, got ${t2.newStartTime}`);
});

test('CircadianEngine: findBestSlot never rewinds into the past for tasks exceeding remaining hours today', () => {
  const lateLongTask = findBestSlot({
    taskTitle: '8-hour Deep Architecture Sprint',
    category: 'deep_work',
    durationMinutes: 480,
    currentDate: '2026-11-25',
    nowMinutes: 20 * 60, // 20:00
    routine: baseRoutine,
    timeZone: 'UTC',
  });

  assert.equal(lateLongTask.hasConflictWarning, true);
  assert.ok(
    lateLongTask.reason.includes('exceeds remaining hours today'),
    `Expected explicit overflow reason, got ${lateLongTask.reason}`
  );
});
