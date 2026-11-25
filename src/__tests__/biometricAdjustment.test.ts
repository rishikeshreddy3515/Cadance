import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClampedBiometricAdjustment,
  deriveBiometricsFromSamples,
} from '../utils/biometricAdjustment.ts';
import { energy } from '../engine/circadianEngine.ts';
import type { RoutineModel } from '../types/energy.ts';

const baselineRoutine: RoutineModel = {
  id: 'r1',
  wakeTime: '06:30',
  sleepTime: '22:30',
  chronotype: 'MODERATE',
};

test('Health Connect Derivation: returns honest unavailable when all records are empty', () => {
  const res = deriveBiometricsFromSamples({
    sleepRecords: [],
    heartRateRecords: [],
    hrvRecords: [],
    targetDate: '2026-11-25',
    timeZone: 'Asia/Kolkata',
  });

  assert.equal(res.source, 'unavailable');
  assert.equal(res.sleepHours, null);
  assert.equal(res.hrvMs, null);
  assert.equal(res.restingHrBpm, null);
  assert.equal(res.readinessScore, null);
  assert.equal(res.sleepHoursText, '--');
});

test('Health Connect Derivation: filters impossible sensor outliers and derives measured signals', () => {
  const res = deriveBiometricsFromSamples({
    sleepRecords: [
      {
        startTime: '2026-11-24T17:00:00.000Z', // 22:30 IST
        endTime: '2026-11-25T00:00:00.000Z',   // 05:30 IST (7.0h)
      },
      {
        startTime: '2026-11-20T00:00:00.000Z',
        endTime: '2026-11-22T00:00:00.000Z', // 48h outlier -> must discard!
      },
    ],
    heartRateRecords: [
      {
        startTime: '2026-11-25T01:00:00.000Z',
        samples: [
          { beatsPerMinute: 56 },
          { beatsPerMinute: 62 },
          { beatsPerMinute: 999 }, // outlier -> discarded
          { beatsPerMinute: 12 },  // outlier -> discarded
        ],
      },
    ],
    hrvRecords: [
      { time: '2026-11-25T01:00:00.000Z', heartRateVariabilityMillis: 68 },
      { time: '2026-11-25T02:00:00.000Z', heartRateVariabilityMillis: 500 }, // outlier -> discarded
    ],
    targetDate: '2026-11-25',
    timeZone: 'Asia/Kolkata',
  });

  assert.equal(res.source, 'measured');
  assert.equal(res.sleepHours, 7.0);
  assert.equal(res.sleepHoursText, '7h 00');
  assert.equal(res.restingHrBpm, 56);
  assert.equal(res.hrvMs, 68);
  assert.ok(typeof res.readinessScore === 'number' && res.readinessScore >= 60);
});

test('Health Connect Engine Adjustment: short sleep shifts peak & clamps factor against extreme inputs', () => {
  const poor = computeClampedBiometricAdjustment({
    date: '2026-11-25',
    sleepHours: 4.5,
    hrvMs: 28,
    restingHrBpm: 82,
    readinessScore: 48,
    source: 'measured',
  });

  assert.ok(poor.factor >= 0.82 && poor.factor < 1.0);
  assert.ok(poor.peakShiftHours > 0 && poor.peakShiftHours <= 0.75);
  assert.ok(poor.explanation?.includes('Short sleep'));

  // Extreme bad data stays safely clamped to [0.82, 1.10]
  const extreme = computeClampedBiometricAdjustment({
    date: '2026-11-25',
    sleepHours: 1,
    hrvMs: 5,
    restingHrBpm: 140,
    readinessScore: 1,
    source: 'measured',
  });
  assert.equal(extreme.factor, 0.82);

  // Unavailable data produces zero curve distortion
  const unavailable = computeClampedBiometricAdjustment({
    date: '2026-11-25',
    sleepHours: 4,
    hrvMs: 20,
    restingHrBpm: 90,
    readinessScore: 40,
    source: 'unavailable',
  });
  assert.equal(unavailable.factor, 1.0);
  assert.equal(unavailable.explanation, null);

  // Circadian engine applies measured adjustment consistently
  const normalPt = energy(9.5, baselineRoutine, [], undefined);
  const tiredPt = energy(9.5, baselineRoutine, [], {
    date: '2026-11-25',
    sleepHours: 4.5,
    hrvMs: 28,
    restingHrBpm: 82,
    readinessScore: 48,
    source: 'measured',
  });
  assert.ok(tiredPt.baselineScore < normalPt.baselineScore);
});
