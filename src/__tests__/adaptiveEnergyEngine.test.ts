import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADAPTIVE_ALPHA,
  addBehaviorCounts,
  adaptiveDeltaAtHour,
  applyAdaptiveProfile,
  buildClosedHourSignals,
  computeHourlyObservation,
  computeSmoothedAdaptiveDeltas,
  deriveTaskBehaviorIncrements,
  getAdaptiveLearningStatus,
  ingestHourlySignals,
  negateBehaviorIncrements,
  resetAdaptiveProfile,
  sanitizeAdaptiveProfile,
  splitIntervalIntoLocalHours,
  updateAdaptiveProfile,
  type AdaptiveEnergyProfile,
  type HourlyBehaviorSignal,
} from '../engine/adaptiveEnergyEngine.ts';
import {
  computeAdaptiveEnergyWindows,
  computeDeterministicReplan,
  energy,
  findBestSlot,
} from '../engine/circadianEngine.ts';
import {
  MockDigitalWellbeingProvider,
  NoOpDigitalWellbeingProvider,
} from '../services/digitalWellbeingProvider.ts';
import {
  buildBestSlotRequestPayload,
  buildReplanRequestPayload,
  type BestSlotParams,
  type ReplanParams,
} from '../services/aiScheduler.ts';
import { RequestPayloadSchema } from '../utils/aiSchemas.ts';
import type { RoutineModel } from '../types/energy.ts';

const routine: RoutineModel = {
  id: 'r-adaptive',
  wakeTime: '06:30',
  sleepTime: '22:30',
  chronotype: 'MODERATE',
};

function signal(overrides: Partial<HourlyBehaviorSignal> = {}): HourlyBehaviorSignal {
  return {
    hour: 10,
    dateIso: '2026-03-02',
    focusCompletedMinutes: 0,
    focusAbandonedCount: 0,
    tasksCompletedCount: 0,
    tasksDeferredCount: 0,
    distractionMinutes: 0,
    pickupCount: 0,
    isSleepOrClassBlock: false,
    ...overrides,
  };
}

function profileWith(
  entries: Record<number, { delta: number; sampleCount?: number; lastUpdatedIso?: string }>
): AdaptiveEnergyProfile {
  const p = resetAdaptiveProfile();
  for (const [h, e] of Object.entries(entries)) {
    p.buckets[Number(h)] = {
      hour: Number(h),
      delta: e.delta,
      sampleCount: e.sampleCount ?? 5,
      lastUpdatedIso: e.lastUpdatedIso ?? '2026-03-01T00:00:00',
    };
  }
  return p;
}

const near = (actual: number, expected: number, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < eps, `expected ${expected}, got ${actual}`);

// Learned peak 14:00–17:00, learned distraction slump over the baseline peak 09:00–12:00
const shiftedProfile = profileWith({
  9: { delta: -25 },
  10: { delta: -25 },
  11: { delta: -25 },
  14: { delta: 25 },
  15: { delta: 25 },
  16: { delta: 25 },
});

// ============================================================================
// EWMA, clamping, decay, confidence, smoothing
// ============================================================================

test('Adaptive: EWMA step applies alpha=0.18 toward the hourly observation', () => {
  const s = signal({ focusCompletedMinutes: 60 }); // obs = +15
  assert.equal(computeHourlyObservation(s), 15);

  const p1 = updateAdaptiveProfile(resetAdaptiveProfile(), s);
  near(p1.buckets[10].delta, ADAPTIVE_ALPHA * 15);
  assert.equal(p1.buckets[10].sampleCount, 1);
  assert.equal(p1.buckets[10].lastUpdatedIso, '2026-03-02T10:00:00');

  const p2 = updateAdaptiveProfile(p1, { ...s, dateIso: '2026-03-03' });
  near(p2.buckets[10].delta, (1 - ADAPTIVE_ALPHA) * 2.7 + ADAPTIVE_ALPHA * 15);
  assert.equal(p2.buckets[10].sampleCount, 2);
  // other hours untouched
  assert.equal(p2.buckets[9].delta, 0);
});

test('Adaptive: observations and deltas stay clamped to [-25, +25]', () => {
  const great = signal({
    focusCompletedMinutes: 120,
    tasksCompletedCount: 5,
    screenUsageKnown: true,
  });
  const awful = signal({
    distractionMinutes: 120,
    pickupCount: 40,
    focusAbandonedCount: 5,
    tasksDeferredCount: 5,
  });
  assert.equal(computeHourlyObservation(great), 25);
  assert.equal(computeHourlyObservation(awful), -25);

  let up = resetAdaptiveProfile();
  let down = resetAdaptiveProfile();
  for (let d = 1; d <= 200; d++) {
    const dateIso = `2026-${String(1 + Math.floor((d - 1) / 28)).padStart(2, '0')}-${String(((d - 1) % 28) + 1).padStart(2, '0')}`;
    up = updateAdaptiveProfile(up, { ...great, dateIso });
    down = updateAdaptiveProfile(down, { ...awful, dateIso });
  }
  assert.ok(up.buckets[10].delta <= 25 && up.buckets[10].delta > 24.9);
  assert.ok(down.buckets[10].delta >= -25 && down.buckets[10].delta < -24.9);
});

test('Adaptive: idle hours decay toward 0 (7-day grace, then 14-day half-life)', () => {
  const p = profileWith({ 9: { delta: 20, lastUpdatedIso: '2026-01-01T09:00:00' } });
  const focus = { hour: 9, focusCompletedMinutes: 60 }; // obs = +15

  const withinGrace = updateAdaptiveProfile(p, signal({ ...focus, dateIso: '2026-01-08' }));
  near(withinGrace.buckets[9].delta, 0.82 * 20 + 0.18 * 15);

  const afterHalfLife = updateAdaptiveProfile(p, signal({ ...focus, dateIso: '2026-01-22' }));
  near(afterHalfLife.buckets[9].delta, 0.82 * 10 + 0.18 * 15);

  // Read side: decay is measured from the profile's newest observation (deterministic, no clock)
  const fresh = computeSmoothedAdaptiveDeltas(p);
  near(fresh[9], 0.6 * 20);
  const stale = profileWith({
    9: { delta: 20, lastUpdatedIso: '2026-01-01T09:00:00' },
    20: { delta: 0, lastUpdatedIso: '2026-01-22T20:00:00' },
  });
  near(computeSmoothedAdaptiveDeltas(stale)[9], 0.6 * 10);
});

test('Adaptive: cold-start confidence ramps in over 5 samples', () => {
  const effectiveAt = (n: number) =>
    computeSmoothedAdaptiveDeltas(profileWith({ 12: { delta: 25, sampleCount: n } }))[12];
  near(effectiveAt(0), 0);
  near(effectiveAt(1), 0.6 * 25 * 0.2);
  near(effectiveAt(3), 0.6 * 25 * 0.6);
  near(effectiveAt(5), 0.6 * 25);
  near(effectiveAt(12), 0.6 * 25);
});

test('Adaptive: circular 3-hour smoothing [0.2, 0.6, 0.2] wraps midnight and blends cleanly', () => {
  const p = profileWith({ 23: { delta: 25 } });
  const s = computeSmoothedAdaptiveDeltas(p);
  near(s[22], 5);
  near(s[23], 15);
  near(s[0], 5);
  near(s[1], 0);

  // Interpolated between bucket centers → no stair steps for the Skia wave
  near(adaptiveDeltaAtHour(p, 23.5), 15);
  near(adaptiveDeltaAtHour(p, 0.0), 10);

  const blended = applyAdaptiveProfile(Array(24).fill(50), p);
  assert.equal(blended[23], 65);
  assert.equal(blended[12], 50);
  assert.equal(applyAdaptiveProfile(Array(24).fill(95), p)[23], 100);
  assert.equal(applyAdaptiveProfile(Array(24).fill(3), resetAdaptiveProfile())[0], 5);
});

// ============================================================================
// Laptop blind-spot, sleep/class blocks, idempotency
// ============================================================================

test('Adaptive: zero phone usage without a Cadence task/focus session is neutral (no update)', () => {
  const quiet = signal({ distractionMinutes: 0, pickupCount: 0 });
  assert.equal(computeHourlyObservation(quiet), null);
  const p = resetAdaptiveProfile();
  assert.equal(updateAdaptiveProfile(p, quiet), p);

  const res = ingestHourlySignals({ profile: p, ingestedKeys: [] }, [quiet]);
  assert.equal(res.profile.buckets[10].delta, 0);
  assert.equal(res.profile.buckets[10].sampleCount, 0);
  assert.equal(res.appliedCount, 0);

  // A few pickups alone are still not evidence; real distraction is
  assert.equal(computeHourlyObservation(signal({ pickupCount: 3 })), null);
  assert.ok((computeHourlyObservation(signal({ distractionMinutes: 20 })) ?? 0) < 0);

  // Streak bonus needs real screen data: no-op provider zeros are unknown, not "no pickups"
  assert.equal(computeHourlyObservation(signal({ focusCompletedMinutes: 30 })), 7.5);
  assert.equal(
    computeHourlyObservation(signal({ focusCompletedMinutes: 30, screenUsageKnown: true })),
    12.5
  );
});

test('Adaptive: sleep and class blocks are never rewarded or penalized', () => {
  assert.equal(
    computeHourlyObservation(signal({ focusCompletedMinutes: 60, distractionMinutes: 30, isSleepOrClassBlock: true })),
    null
  );
});

test('Adaptive: ingesting the same dateIso + hour twice applies once', () => {
  const s = signal({ focusCompletedMinutes: 45, tasksCompletedCount: 1 });
  const first = ingestHourlySignals({ profile: resetAdaptiveProfile(), ingestedKeys: [] }, [s, s]);
  assert.equal(first.appliedCount, 1);
  assert.deepEqual(first.ingestedKeys, ['2026-03-02T10']);

  const again = ingestHourlySignals(first, [s]);
  assert.equal(again.appliedCount, 0);
  assert.equal(again.profile, first.profile);
  assert.equal(again.profile.buckets[10].sampleCount, 1);
});

test('Adaptive: ingested markers older than 30 days are pruned', () => {
  const res = ingestHourlySignals({ profile: resetAdaptiveProfile(), ingestedKeys: ['2026-01-01T10'] }, [
    signal({ dateIso: '2026-03-02', focusCompletedMinutes: 30 }),
  ]);
  assert.deepEqual(res.ingestedKeys, ['2026-03-02T10']);
});

test('Adaptive: learning status counts days (one sample per hour per day)', () => {
  assert.deepEqual(getAdaptiveLearningStatus(resetAdaptiveProfile()), { mode: 'none', days: 0 });
  assert.deepEqual(getAdaptiveLearningStatus(profileWith({ 10: { delta: 3, sampleCount: 2 } })), {
    mode: 'learning',
    days: 2,
  });
  assert.deepEqual(getAdaptiveLearningStatus(shiftedProfile), { mode: 'personalized', days: 5 });
});

test('Adaptive: malformed persisted profiles reset to neutral', () => {
  assert.deepEqual(sanitizeAdaptiveProfile(null), resetAdaptiveProfile());
  assert.deepEqual(sanitizeAdaptiveProfile({ buckets: [1, 2] }), resetAdaptiveProfile());
  const raw = profileWith({ 4: { delta: 99 } });
  assert.equal(sanitizeAdaptiveProfile(raw).buckets[4].delta, 25);
});

// ============================================================================
// Scheduling integration
// ============================================================================

test('Adaptive: energy() is unchanged without a profile and lifts learned peak hours with one', () => {
  const base = energy(15.5, routine);
  assert.deepEqual(energy(15.5, routine, [], null, null), base);
  const lifted = energy(15.5, routine, [], null, shiftedProfile);
  assert.ok(lifted.boostedScore >= base.boostedScore + 20);
  // Sleep hours are never adjusted
  assert.equal(energy(2, routine, [], null, shiftedProfile).boostedScore, energy(2, routine).boostedScore);
});

test('Adaptive: findBestSlot moves heavy focus into the learned peak and out of the learned slump', () => {
  const params = {
    taskTitle: 'Write thesis chapter',
    category: 'deep_work' as const,
    durationMinutes: 60,
    currentDate: '2026-03-02',
    nowMinutes: 0,
    routine,
    timeZone: 'UTC',
  };
  const startHour = (hhmm: string) => Number(hhmm.split(':')[0]);

  const baseline = findBestSlot(params);
  assert.ok(startHour(baseline.suggested_start_time) >= 9 && startHour(baseline.suggested_start_time) < 12);

  const adaptive = findBestSlot({ ...params, adaptiveProfile: shiftedProfile });
  const h = startHour(adaptive.suggested_start_time);
  assert.ok(h >= 14 && h < 17, `expected learned peak, got ${adaptive.suggested_start_time}`);
  assert.match(adaptive.reason, /usual focus hours/);

  const replan = computeDeterministicReplan({
    triggerReason: 'Running late',
    overdueMinutes: 0,
    currentDate: '2026-03-02',
    nowMinutes: 390,
    routine,
    timeZone: 'UTC',
    remainingSchedule: [{ id: 't1', title: 'Deep work', category: 'deep_work', durationMinutes: 60 }],
    adaptiveProfile: shiftedProfile,
  });
  const replanHour = startHour(replan.suggested_changes[0].newStartTime);
  assert.ok(replanHour >= 14 && replanHour < 17, `replan got ${replan.suggested_changes[0].newStartTime}`);
});

test('Adaptive: derived windows only appear once the profile is confident', () => {
  assert.equal(computeAdaptiveEnergyWindows(routine, null), null);
  assert.equal(
    computeAdaptiveEnergyWindows(routine, profileWith({ 15: { delta: 25, sampleCount: 2 } })),
    null
  );
  const windows = computeAdaptiveEnergyWindows(routine, shiftedProfile);
  assert.ok(windows);
  const peakStart = Number(windows.peak.start.split(':')[0]);
  assert.ok(peakStart >= 13 && peakStart <= 16, `peak ${windows.peak.start}`);
});

// ============================================================================
// Privacy boundary
// ============================================================================

test('Privacy: ai-schedule payloads carry only derived windows, never raw screen-time/package/pickup data', () => {
  const leakyExtras = {
    distractionPackages: ['com.instagram.android'],
    pickupCount: 42,
    distractionMinutes: 90,
    screenTime: 300,
    ledger: { '2026-03-02T10': { focusCompletedMinutes: 25 } },
  };
  const bestSlotParams = {
    taskTitle: 'Deep work',
    category: 'deep_work',
    durationMinutes: 60,
    routine,
    adaptiveProfile: shiftedProfile,
    ...leakyExtras,
  } as unknown as BestSlotParams;
  const replanParams = {
    triggerReason: 'Behind',
    overdueMinutes: 30,
    routine,
    adaptiveProfile: shiftedProfile,
    remainingSchedule: [{ title: 'Deep work', category: 'deep_work' }],
    ...leakyExtras,
  } as unknown as ReplanParams;

  const forbidden = /distraction|pickup|package|screen|usage|ledger|sampleCount|delta|buckets|com\./i;
  for (const payload of [
    buildBestSlotRequestPayload(bestSlotParams, '2026-03-02'),
    buildReplanRequestPayload(replanParams, '2026-03-02'),
  ]) {
    assert.doesNotMatch(JSON.stringify(payload), forbidden);
    assert.match(payload.derivedRoutine.morningPeak.start, /^\d{2}:\d{2}$/);
    assert.notEqual(payload.derivedRoutine.morningPeak.start, '09:00'); // personalized, not baseline
    assert.equal(RequestPayloadSchema.safeParse(payload).success, true);
  }
});

// ============================================================================
// Behavior ledger helpers + providers
// ============================================================================

test('Ledger: task completion, un-completion and deferral (only once the slot has started)', () => {
  const at = (iso: string) => Date.parse(iso);
  assert.deepEqual(
    deriveTaskBehaviorIncrements(
      { isCompleted: false },
      { isCompleted: true, completedAt: '2026-03-02T10:15:00.000Z' },
      at('2026-03-02T10:15:00Z'),
      'UTC'
    ),
    [{ dateIso: '2026-03-02', hour: 10, counts: { tasksCompletedCount: 1 } }]
  );
  assert.deepEqual(
    deriveTaskBehaviorIncrements(
      { isCompleted: true, completedAt: '2026-03-02T10:15:00.000Z' },
      { isCompleted: false },
      at('2026-03-02T10:16:00Z'),
      'UTC'
    ),
    [{ dateIso: '2026-03-02', hour: 10, counts: { tasksCompletedCount: -1 } }]
  );

  const prev = { isCompleted: false, scheduledStartTime: '2026-03-02T09:00:00.000Z' };
  const later = { isCompleted: false, scheduledStartTime: '2026-03-02T14:00:00.000Z' };
  assert.deepEqual(deriveTaskBehaviorIncrements(prev, later, at('2026-03-02T09:20:00Z'), 'UTC'), [
    { dateIso: '2026-03-02', hour: 9, counts: { tasksDeferredCount: 1 } },
  ]);
  // Planning ahead (slot not reached) and same-hour nudges are not deferrals
  assert.deepEqual(deriveTaskBehaviorIncrements(prev, later, at('2026-03-02T08:00:00Z'), 'UTC'), []);
  assert.deepEqual(
    deriveTaskBehaviorIncrements(
      prev,
      { isCompleted: false, scheduledStartTime: '2026-03-02T09:30:00.000Z' },
      at('2026-03-02T09:20:00Z'),
      'UTC'
    ),
    []
  );
  assert.deepEqual(deriveTaskBehaviorIncrements(null, later, at('2026-03-02T09:20:00Z'), 'UTC'), []);
});

test('Ledger: counts add, undo subtracts, and never go negative', () => {
  const inc = [{ dateIso: '2026-03-02', hour: 9, counts: { tasksDeferredCount: 1 } }];
  const l1 = addBehaviorCounts({}, inc);
  assert.equal(l1['2026-03-02T09'].tasksDeferredCount, 1);
  const l2 = addBehaviorCounts(l1, negateBehaviorIncrements(inc));
  assert.equal(l2['2026-03-02T09'].tasksDeferredCount, 0);
  const l3 = addBehaviorCounts(l2, negateBehaviorIncrements(inc));
  assert.equal(l3['2026-03-02T09'].tasksDeferredCount, 0);
});

test('Ledger: focus minutes split across local hours (incl. half-hour timezones)', () => {
  const start = Date.parse('2026-03-02T09:40:00Z');
  const end = Date.parse('2026-03-02T10:25:00Z');
  assert.deepEqual(splitIntervalIntoLocalHours(start, end, 'UTC'), [
    { dateIso: '2026-03-02', hour: 9, counts: { focusCompletedMinutes: 20 } },
    { dateIso: '2026-03-02', hour: 10, counts: { focusCompletedMinutes: 25 } },
  ]);
  // 15:10–15:55 in Asia/Kolkata (+05:30): one local hour
  assert.deepEqual(splitIntervalIntoLocalHours(start, end, 'Asia/Kolkata'), [
    { dateIso: '2026-03-02', hour: 15, counts: { focusCompletedMinutes: 45 } },
  ]);
});

test('Ledger: closed-hour signals skip the open hour, ingested hours, and flag blocked hours', () => {
  const ledger = addBehaviorCounts({}, [
    { dateIso: '2026-03-02', hour: 7, counts: { focusCompletedMinutes: 30 } },
    { dateIso: '2026-03-02', hour: 9, counts: { focusCompletedMinutes: 30 } },
    { dateIso: '2026-03-02', hour: 11, counts: { focusCompletedMinutes: 10 } },
  ]);
  const signals = buildClosedHourSignals({
    ledger,
    usageByDate: { '2026-03-02': [{ hour: 8, distractionMinutes: 20, pickupCount: 9 }] },
    nowDateIso: '2026-03-02',
    nowHour: 11,
    ingestedKeys: ['2026-03-02T08'],
    isBlocked: (_d, h) => h === 7,
    screenUsageKnown: true,
  });
  assert.deepEqual(
    signals.map((s) => [s.hour, s.isSleepOrClassBlock]),
    [
      [7, true],
      [9, false],
    ]
  );
});

test('Providers: no-op is a safe empty fallback; mock drives an end-to-end distraction slump', async () => {
  const noop = new NoOpDigitalWellbeingProvider();
  assert.equal(noop.isSupported(), false);
  assert.equal(await noop.hasPermission(), false);
  assert.deepEqual(await noop.getHourlyUsageBuckets('2026-03-02', []), []);

  const days = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'];
  const mock = new MockDigitalWellbeingProvider(
    Object.fromEntries(days.map((d) => [d, [{ hour: 13, distractionMinutes: 30, pickupCount: 12 }]]))
  );

  let state = { profile: resetAdaptiveProfile(), ingestedKeys: [] as string[] };
  for (const dateIso of days) {
    const ledger = addBehaviorCounts({}, [{ dateIso, hour: 10, counts: { focusCompletedMinutes: 50 } }]);
    const signals = buildClosedHourSignals({
      ledger,
      usageByDate: { [dateIso]: await mock.getHourlyUsageBuckets(dateIso, []) },
      nowDateIso: dateIso,
      nowHour: 23,
      ingestedKeys: state.ingestedKeys,
      isBlocked: () => false,
      screenUsageKnown: mock.isSupported() && (await mock.hasPermission()),
    });
    state = ingestHourlySignals(state, signals);
  }

  assert.equal(getAdaptiveLearningStatus(state.profile).mode, 'personalized');
  assert.ok(state.profile.buckets[13].delta < -8, `slump delta ${state.profile.buckets[13].delta}`);
  assert.ok(state.profile.buckets[10].delta > 8, `peak delta ${state.profile.buckets[10].delta}`);
  assert.ok(adaptiveDeltaAtHour(state.profile, 13.5) < 0);
});
