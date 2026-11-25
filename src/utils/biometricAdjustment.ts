import type { BiometricDataSource, DailyBiometrics } from '../types/energy.ts';
import { getDeviceTimezone, getLocalDateString } from './timezone.ts';

export interface BiometricAdjustmentSummary {
  factor: number; // Clamped [0.82, 1.10]
  peakShiftHours: number; // Clamped [-0.25, +0.75]
  ceilingDeltaPct: number;
  explanation: string | null;
}

export interface SleepSessionSample {
  startTime: string;
  endTime: string;
}

export interface HeartRateSampleRecord {
  startTime?: string;
  samples?: { beatsPerMinute?: number }[];
}

export interface HrvSampleRecord {
  time?: string;
  heartRateVariabilityMillis?: number;
}

/**
 * Aggregates 1 to 7 days of Health Connect sleep, resting heart rate, and HRV records
 * into bounded daily summary metrics without ever inventing fake values.
 */
export function deriveBiometricsFromSamples(params: {
  sleepRecords: SleepSessionSample[];
  heartRateRecords: HeartRateSampleRecord[];
  hrvRecords: HrvSampleRecord[];
  targetDate?: string;
  timeZone?: string;
}): DailyBiometrics {
  const tz = params.timeZone || getDeviceTimezone();
  const dateStr = params.targetDate || getLocalDateString(new Date(), tz);

  // 1. Derive sleep duration: prefer targetDate window, fallback to clean multi-day mean
  const sleepByDay = new Map<string, number>();
  for (const r of params.sleepRecords || []) {
    const startMs = new Date(r.startTime).getTime();
    const endMs = new Date(r.endTime).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) continue;
    const hours = (endMs - startMs) / (1000 * 60 * 60);
    if (hours <= 0 || hours > 16) continue; // Discard corrupted outlier session
    const wakeDay = getLocalDateString(new Date(endMs), tz);
    sleepByDay.set(wakeDay, (sleepByDay.get(wakeDay) || 0) + hours);
  }

  let sleepHours: number | null = null;
  let sleepFromToday = false;
  if (sleepByDay.has(dateStr)) {
    const val = Math.min(16, Math.max(0.5, sleepByDay.get(dateStr)!));
    sleepHours = Math.round(val * 10) / 10;
    sleepFromToday = true;
  } else if (sleepByDay.size > 0) {
    const validDays = Array.from(sleepByDay.values()).filter((h) => h >= 0.5 && h <= 16);
    if (validDays.length > 0) {
      const avg = validDays.reduce((a, b) => a + b, 0) / validDays.length;
      sleepHours = Math.round(avg * 10) / 10;
    }
  }

  // 2. Resting heart rate (clamp physiological bounds 30..180 bpm; take lower resting quartile when mixed)
  const hrValues: number[] = [];
  let hrTodayCount = 0;
  for (const rec of params.heartRateRecords || []) {
    const isToday = rec.startTime
      ? getLocalDateString(new Date(rec.startTime), tz) === dateStr
      : true;
    for (const s of rec.samples || []) {
      const bpm = s?.beatsPerMinute;
      if (typeof bpm === 'number' && bpm >= 30 && bpm <= 180) {
        hrValues.push(bpm);
        if (isToday) hrTodayCount++;
      }
    }
  }

  let restingHrBpm: number | null = null;
  if (hrValues.length > 0) {
    const sorted = [...hrValues].sort((a, b) => a - b);
    const quartileCount = Math.max(1, Math.ceil(sorted.length * 0.25));
    const lowest = sorted.slice(0, quartileCount);
    restingHrBpm = Math.round(lowest.reduce((a, b) => a + b, 0) / lowest.length);
  }

  // 3. HRV RMSSD average (clamp physiological bounds 5..250 ms)
  const hrvValues: number[] = [];
  let hrvTodayCount = 0;
  for (const r of params.hrvRecords || []) {
    const val = r?.heartRateVariabilityMillis;
    if (typeof val === 'number' && val >= 5 && val <= 250) {
      hrvValues.push(val);
      if (!r.time || getLocalDateString(new Date(r.time), tz) === dateStr) {
        hrvTodayCount++;
      }
    }
  }

  let hrvMs: number | null = null;
  if (hrvValues.length > 0) {
    hrvMs = Math.round(hrvValues.reduce((a, b) => a + b, 0) / hrvValues.length);
  }

  if (sleepHours === null && restingHrBpm === null && hrvMs === null) {
    return {
      date: dateStr,
      sleepHours: null,
      sleepHoursText: '--',
      hrvMs: null,
      restingHrBpm: null,
      readinessScore: null,
      source: 'unavailable',
      statusReason: 'No valid Health Connect records found in recent 7-day window.',
    };
  }

  // Compute readiness strictly from signals actually measured
  let weightedSum = 0;
  let totalWeight = 0;
  if (hrvMs !== null) {
    weightedSum += Math.min(100, Math.max(35, (hrvMs / 70) * 80)) * 0.45;
    totalWeight += 0.45;
  }
  if (sleepHours !== null) {
    weightedSum += Math.min(100, Math.max(35, (sleepHours / 8) * 85)) * 0.4;
    totalWeight += 0.4;
  }
  if (restingHrBpm !== null) {
    weightedSum += Math.min(100, Math.max(35, (65 / restingHrBpm) * 85)) * 0.15;
    totalWeight += 0.15;
  }

  const readinessScore = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : null;

  let sleepHoursText = '--';
  if (sleepHours !== null) {
    const h = Math.floor(sleepHours);
    const m = Math.round((sleepHours - h) * 60);
    sleepHoursText = `${h}h ${String(m).padStart(2, '0')}`;
  }

  const hasTodayTelemetry = sleepFromToday || hrTodayCount > 0 || hrvTodayCount > 0;
  const source: BiometricDataSource = hasTodayTelemetry ? 'measured' : 'estimated';

  return {
    date: dateStr,
    sleepHours,
    sleepHoursText,
    hrvMs,
    restingHrBpm,
    readinessScore,
    source,
    statusReason:
      source === 'measured'
        ? 'Measured via Android Health Connect'
        : 'Estimated from recent 7-day Health Connect baseline',
  };
}

/**
 * Bounded, explainable adjustment that wearable telemetry applies to the circadian energy curve.
 * Only modulates when `source === 'measured'` (clamped strictly to protect schedules from noisy sensors).
 */
export function computeClampedBiometricAdjustment(
  biometrics?: DailyBiometrics | null
): BiometricAdjustmentSummary {
  if (!biometrics || biometrics.source !== 'measured') {
    return {
      factor: 1.0,
      peakShiftHours: 0,
      ceilingDeltaPct: 0,
      explanation: null,
    };
  }

  let adjustment = 0;
  let peakShiftHours = 0;
  const reasons: string[] = [];

  if (typeof biometrics.sleepHours === 'number' && biometrics.sleepHours > 0) {
    const sleep = Math.min(12, Math.max(1, biometrics.sleepHours));
    adjustment += ((sleep - 7.5) / 8) * 0.12;
    if (sleep < 6.5) {
      peakShiftHours = Math.min(0.75, (6.5 - sleep) * 0.25);
      reasons.push(`Short sleep (${sleep.toFixed(1)}h) shifts your peak slightly later`);
    } else if (sleep >= 7.5) {
      reasons.push(`Solid sleep (${sleep.toFixed(1)}h) supports your full peak`);
    }
  }

  if (typeof biometrics.hrvMs === 'number' && biometrics.hrvMs > 0) {
    const hrv = Math.min(200, Math.max(5, biometrics.hrvMs));
    adjustment += ((hrv - 55) / 60) * 0.06;
    if (hrv < 35) {
      reasons.push(`lower HRV (${Math.round(hrv)}ms) reduces strain capacity`);
    } else if (hrv >= 65) {
      reasons.push(`strong HRV (${Math.round(hrv)}ms)`);
    }
  }

  if (typeof biometrics.restingHrBpm === 'number' && biometrics.restingHrBpm > 0) {
    const rhr = Math.min(140, Math.max(35, biometrics.restingHrBpm));
    if (rhr >= 78) {
      adjustment -= 0.04;
      reasons.push(`elevated resting HR (${Math.round(rhr)} bpm)`);
    }
  }

  if (reasons.length === 0 && typeof biometrics.readinessScore === 'number') {
    adjustment = ((biometrics.readinessScore - 80) / 100) * 0.14;
    reasons.push(`Readiness ${biometrics.readinessScore}%`);
  }

  const clampedFactor = Math.max(0.82, Math.min(1.1, 1 + adjustment));
  const ceilingDeltaPct = Math.round((clampedFactor - 1) * 100);
  const clampedPeakShift = Math.max(-0.25, Math.min(0.75, peakShiftHours));

  const deltaCopy =
    ceilingDeltaPct > 0
      ? `+${ceilingDeltaPct}% energy ceiling`
      : ceilingDeltaPct < 0
        ? `${ceilingDeltaPct}% energy ceiling`
        : 'neutral ceiling';

  const explanation =
    reasons.length > 0
      ? `${reasons.join(' · ')} (${deltaCopy}).`
      : `Health Connect biometrics active (${deltaCopy}).`;

  return {
    factor: clampedFactor,
    peakShiftHours: clampedPeakShift,
    ceilingDeltaPct,
    explanation,
  };
}
