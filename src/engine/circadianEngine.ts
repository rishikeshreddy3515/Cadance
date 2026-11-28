/**
 * Cadence Unified Circadian Energy & Scheduling Engine
 *
 * Pure TypeScript module — zero React, React Native, network, or implicit Date.now() calls.
 * Serves as the SINGLE SOURCE OF TRUTH for:
 *  - Circadian phase windows (calculateCircadianPhases)
 *  - Continuous energy curve evaluation energy(t, profile, boosts, biometrics)
 *  - 24-hour energy timeline & Skia wave curve sampling
 *  - Real-time phase badge & readiness estimation
 *  - Conflict-free deterministic best-slot selection & schedule replanning
 */

import type { CadenceActivity } from '../theme/colors.ts';
import type {
  RoutineModel,
  CircadianPhases,
  EnergyPoint,
  BoostOption,
  DailyBiometrics,
} from '../types/energy.ts';
import {
  timeToDecimalHour,
  decimalHourToTime,
  minutesToHHMM,
  utcIsoToLocalParts,
} from '../utils/timezone.ts';
import { computeClampedBiometricAdjustment } from '../utils/biometricAdjustment.ts';
import {
  adaptiveDeltaAtHour,
  applyAdaptiveProfile,
  deriveAdaptiveWindows,
  getAdaptiveLearningStatus,
  type AdaptiveEnergyProfile,
} from './adaptiveEnergyEngine.ts';

/** Slot-score points per learned energy point for focus-heavy work (±25 → ±75, enough to leave a phase window). */
const ADAPTIVE_SLOT_WEIGHT = 3;

export type CircadianPhaseKey =
  | 'sleep'
  | 'cortisol'
  | 'peak'
  | 'steady'
  | 'slump'
  | 'second_wind'
  | 'wind_down';

export interface NormalizedRoutineWindows {
  wakeHour: number;
  sleepHour: number;
  windDownHour: number;
  caffeineCutoffHour: number;
  chronotype: 'EARLY_BIRD' | 'MODERATE' | 'NIGHT_OWL';
  cortisolStart: number;
  cortisolEnd: number;
  cortisolPeak: number;
  peakStart: number;
  peakEnd: number;
  slumpStart: number;
  slumpEnd: number;
  secondWindStart: number;
  secondWindEnd: number;
  melatoninStart: number;
  melatoninEnd: number;
}

export interface EnergyEvaluation {
  hour: number;
  time: string;
  baselineScore: number;
  boostedScore: number;
  phase: string;
  phaseKey: CircadianPhaseKey;
  color: string;
  biometricFactor: number;
}

export interface OccupiedSlotInput {
  id?: string;
  title?: string;
  startTime?: string | null;
  endTime?: string | null;
  durationMinutes?: number;
  category?: string;
  isCompleted?: boolean;
  isLocked?: boolean;
}

export interface BestSlotSuggestion {
  suggested_start_time: string;
  suggested_end_time: string;
  reason: string;
  energyScore: number;
  hasConflictWarning: boolean;
}

export interface ReplanTaskInput {
  id?: string;
  title: string;
  category?: CadenceActivity;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  durationMinutes?: number;
  priority?: string;
  isCompleted?: boolean;
}

export interface DeterministicReplanChange {
  taskId?: string;
  title: string;
  originalStartTime: string;
  newStartTime: string;
  reason: string;
  category?: CadenceActivity;
  indicator: 'peak' | 'slump' | 'meal' | 'caffeineCutoff' | 'secondWind';
}

export interface DeterministicReplanResult {
  headline: string;
  overdueText: string;
  suggested_changes: DeterministicReplanChange[];
}

function normHour(h: number): number {
  return ((h % 24) + 24) % 24;
}

/**
 * Forward circular distance in hours from `fromH` to `toH` in [0, 24).
 */
function hoursForward(fromH: number, toH: number): number {
  return ((toH - fromH) % 24 + 24) % 24;
}

/**
 * Checks if hour `h` lies in circular interval [startH, endH) (handles midnight wrap cleanly).
 */
export function isHourInWindow(h: number, startH: number, endH: number): boolean {
  const nh = normHour(h);
  const ns = normHour(startH);
  const ne = normHour(endH);
  if (Math.abs(ns - ne) < 1e-6) return false;
  if (ns < ne) {
    return nh >= ns && nh < ne;
  }
  return nh >= ns || nh < ne;
}

/**
 * Smooth cosine ease in [0, 1] -> [0, 1].
 */
function smoothCosine(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * clamped);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Normalizes a RoutineModel (supporting camelCase, snake_case, and chronotype presets)
 * into clean decimal-hour phase boundaries.
 */
export function normalizeRoutineProfile(routine?: RoutineModel | null): NormalizedRoutineWindows {
  const r = routine || ({} as Partial<RoutineModel>);
  const chronotype = r.chronotype || 'MODERATE';

  const wakeHour = timeToDecimalHour(r.wakeTime || r.wake_time || '06:30');
  const sleepHour = timeToDecimalHour(r.sleepTime || r.sleep_time || '22:30');
  const windDownStr = r.windDownTime || r.wind_down_time;
  const windDownHour = windDownStr ? timeToDecimalHour(windDownStr) : normHour(sleepHour - 1.0);
  const caffeineStr = r.caffeineCutoff || r.caffeine_cutoff;
  const caffeineCutoffHour = caffeineStr
    ? timeToDecimalHour(caffeineStr)
    : normHour(sleepHour - (r.caffeineCutoffHoursBeforeSleep || 8.5));

  // Chronotype default offsets (single unified table used across Onboarding, Modal & Scheduler)
  let defPeakStartOffset = 2.5;
  let defPeakEndOffset = 5.5;
  let defSlumpStartOffset = 6.5;
  let defSlumpEndOffset = 8.5;
  let defSecondStartOffset = 9.5;
  let defSecondEndOffset = 12.0;

  if (chronotype === 'EARLY_BIRD') {
    defPeakStartOffset = 2.0;
    defPeakEndOffset = 4.5;
    defSlumpStartOffset = 6.5;
    defSlumpEndOffset = 9.0;
    defSecondStartOffset = 10.0;
    defSecondEndOffset = 11.5;
  } else if (chronotype === 'NIGHT_OWL') {
    defSlumpStartOffset = 4.5;
    defSlumpEndOffset = 6.5;
    defPeakStartOffset = 6.5;
    defPeakEndOffset = 10.5;
    defSecondStartOffset = 11.0;
    defSecondEndOffset = 13.0;
  }

  const peakStartStr = r.peakStart || r.peak_start;
  const peakEndStr = r.peakEnd || r.peak_end;
  const slumpStartStr = r.slumpStart || r.slump_start;
  const slumpEndStr = r.slumpEnd || r.slump_end;
  const secondStartStr = r.secondWindStart || r.second_wind_start;
  const secondEndStr = r.secondWindEnd || r.second_wind_end;

  return {
    wakeHour,
    sleepHour,
    windDownHour,
    caffeineCutoffHour,
    chronotype,
    cortisolStart: wakeHour,
    cortisolEnd: normHour(wakeHour + 1.5),
    cortisolPeak: normHour(wakeHour + 0.75),
    peakStart: peakStartStr ? timeToDecimalHour(peakStartStr) : normHour(wakeHour + defPeakStartOffset),
    peakEnd: peakEndStr ? timeToDecimalHour(peakEndStr) : normHour(wakeHour + defPeakEndOffset),
    slumpStart: slumpStartStr ? timeToDecimalHour(slumpStartStr) : normHour(wakeHour + defSlumpStartOffset),
    slumpEnd: slumpEndStr ? timeToDecimalHour(slumpEndStr) : normHour(wakeHour + defSlumpEndOffset),
    secondWindStart: secondStartStr
      ? timeToDecimalHour(secondStartStr)
      : normHour(wakeHour + defSecondStartOffset),
    secondWindEnd: secondEndStr
      ? timeToDecimalHour(secondEndStr)
      : normHour(wakeHour + defSecondEndOffset),
    melatoninStart: normHour(sleepHour - 2.0),
    melatoninEnd: sleepHour,
  };
}

/**
 * Single source of truth for Circadian Phase windows.
 */
export function calculateCircadianPhases(routine: RoutineModel): CircadianPhases {
  const w = normalizeRoutineProfile(routine);
  return {
    cortisolAwakening: {
      name: 'Cortisol Awakening Response',
      start: decimalHourToTime(w.cortisolStart),
      end: decimalHourToTime(w.cortisolEnd),
      peak: decimalHourToTime(w.cortisolPeak),
      description: 'Morning cortisol surge anchors biological clock & clears sleep inertia.',
      category: 'TRANSITION',
      color: '#10B981',
    },
    morningPeakFocus: {
      name: 'Peak Cognitive Bandwidth',
      start: decimalHourToTime(w.peakStart),
      end: decimalHourToTime(w.peakEnd),
      description: 'Maximum prefrontal cortex alertness; ideal for complex problem solving.',
      category: 'PEAK',
      color: '#5B8A3C',
    },
    postprandialDip: {
      name: 'Circadian Postprandial Trough',
      start: decimalHourToTime(w.slumpStart),
      end: decimalHourToTime(w.slumpEnd),
      description: 'Adenosine load dip and digestive blood diversion; schedule admin or rest.',
      category: 'DIP',
      color: '#F59E0B',
    },
    afternoonPeak: {
      name: 'Physical & Creative Rebound',
      start: decimalHourToTime(w.secondWindStart),
      end: decimalHourToTime(w.secondWindEnd),
      description: 'Peak body temperature, reaction speed, and physical endurance.',
      category: 'PEAK',
      color: '#06B6D4',
    },
    melatoninOnset: {
      name: 'Dim Light Melatonin Onset',
      start: decimalHourToTime(w.melatoninStart),
      end: decimalHourToTime(w.melatoninEnd),
      description: 'Pineal gland initiates melatonin synthesis; restrict blue photons.',
      category: 'RECOVERY',
      color: '#818CF8',
    },
    sleepWindow: {
      name: 'Sleep & Neuro-Restoration',
      start: decimalHourToTime(w.sleepHour),
      end: decimalHourToTime(w.wakeHour),
      description: 'Glymphatic waste clearance, cellular repair, and memory consolidation.',
      category: 'RECOVERY',
      color: '#475569',
    },
  };
}

/**
 * Computes physiological modifier ONLY when biometrics come from verified measurements.
 * Never fabricates signal from missing/unavailable/estimated placeholders.
 */
export function computeMeasuredBiometricFactor(biometrics?: DailyBiometrics | null): number {
  return computeClampedBiometricAdjustment(biometrics).factor;
}

/**
 * SINGLE SOURCE OF TRUTH: Evaluates the human circadian energy/readiness model E(t, profile)
 * at decimal hour `hour` in [0, 24). Identical math drives the Skia curve, Energy Status score,
 * Today badge, and deterministic AI/local scheduler.
 */
export function energy(
  hour: number,
  profile: RoutineModel,
  boosts: BoostOption[] = [],
  biometrics?: DailyBiometrics | null,
  adaptiveProfile?: AdaptiveEnergyProfile | null
): EnergyEvaluation {
  const h = normHour(hour);
  const w = normalizeRoutineProfile(profile);
  const time = decimalHourToTime(h);
  const adjustment = computeClampedBiometricAdjustment(biometrics);
  const biometricFactor = adjustment.factor;

  const sleeping = isHourInWindow(h, w.sleepHour, w.wakeHour);

  // Build ordered key anchor knots in hours-since-wake domain [0, totalAwakeHours]
  const awakeSpan = Math.max(8, hoursForward(w.wakeHour, w.sleepHour) || 16);
  const hoursSinceWake = hoursForward(w.wakeHour, h);

  let baseline = 20;
  let phase = 'Rest & Sleep';
  let phaseKey: CircadianPhaseKey = 'sleep';
  let color = '#475569';

  if (sleeping) {
    const minsBeforeWake = hoursForward(h, w.wakeHour);
    if (minsBeforeWake <= 0.5) {
      baseline = lerp(20, 32, smoothCosine(1 - minsBeforeWake / 0.5));
    } else {
      baseline = 20;
    }
  } else {
    // Evaluate continuous piecewise raised-cosine spline through biological phase knots (with bounded sleep lag)
    const peakMidOffset =
      hoursForward(w.wakeHour, w.peakStart) +
      hoursForward(w.peakStart, w.peakEnd) * 0.5 +
      adjustment.peakShiftHours;
    const slumpMidOffset =
      hoursForward(w.wakeHour, w.slumpStart) + hoursForward(w.slumpStart, w.slumpEnd) * 0.5;
    const secondMidOffset =
      hoursForward(w.wakeHour, w.secondWindStart) + hoursForward(w.secondWindStart, w.secondWindEnd) * 0.5;

    const rawKnots: { offset: number; score: number }[] = [
      { offset: 0, score: 34 },
      { offset: 1.25, score: 72 },
      { offset: peakMidOffset, score: 92 },
      { offset: slumpMidOffset, score: 48 },
      { offset: secondMidOffset, score: w.chronotype === 'NIGHT_OWL' ? 88 : 83 },
      { offset: Math.max(12, hoursForward(w.wakeHour, w.windDownHour)), score: 56 },
      { offset: awakeSpan, score: 26 },
    ];

    // Sort monotonically in case Night Owl puts slump before primary peak
    const knots = [...rawKnots].sort((a, b) => a.offset - b.offset);

    if (hoursSinceWake <= knots[0].offset) {
      baseline = knots[0].score;
    } else if (hoursSinceWake >= knots[knots.length - 1].offset) {
      baseline = knots[knots.length - 1].score;
    } else {
      for (let i = 0; i < knots.length - 1; i++) {
        const k1 = knots[i];
        const k2 = knots[i + 1];
        if (hoursSinceWake >= k1.offset && hoursSinceWake <= k2.offset) {
          const span = Math.max(0.05, k2.offset - k1.offset);
          const progress = smoothCosine((hoursSinceWake - k1.offset) / span);
          baseline = lerp(k1.score, k2.score, progress);
          break;
        }
      }
    }

    // Assign authoritative biological phase label (honors custom windows & night owls cleanly)
    if (isHourInWindow(h, w.peakStart, w.peakEnd)) {
      phase = 'Peak Focus';
      phaseKey = 'peak';
      color = '#5B8A3C';
    } else if (isHourInWindow(h, w.slumpStart, w.slumpEnd)) {
      phase = 'Energy Slump';
      phaseKey = 'slump';
      color = '#F59E0B';
    } else if (isHourInWindow(h, w.secondWindStart, w.secondWindEnd)) {
      phase = 'Second Wind';
      phaseKey = 'second_wind';
      color = '#10B981';
    } else if (isHourInWindow(h, w.cortisolStart, w.cortisolEnd)) {
      phase = 'Cortisol Rise';
      phaseKey = 'cortisol';
      color = '#10B981';
    } else if (isHourInWindow(h, w.windDownHour, w.sleepHour)) {
      phase = 'Wind-down';
      phaseKey = 'wind_down';
      color = '#818CF8';
    } else {
      phase = 'Steady Flow';
      phaseKey = 'steady';
      color = '#689F38';
    }
  }

  // Apply optional verified biometric multiplier (only affects waking baseline)
  const modulatedBaseline = sleeping ? baseline : baseline * biometricFactor;

  // Apply active behavioral/protocol boosts (half-sine envelope across impact window)
  let boostDelta = 0;
  for (const b of boosts) {
    if (!b.isActive) continue;
    const boostH = timeToDecimalHour(b.scheduledTime);
    const hoursSinceBoost = hoursForward(boostH, h);
    if (hoursSinceBoost >= 0 && hoursSinceBoost <= b.impactWindowHours) {
      const factor = Math.sin((Math.PI * hoursSinceBoost) / Math.max(0.25, b.impactWindowHours));
      boostDelta += b.energyDelta * factor;
    }
  }

  // Learned personal adjustment (awake hours only; sleep is never scored from behavior)
  const learnedDelta = adaptiveProfile && !sleeping ? adaptiveDeltaAtHour(adaptiveProfile, h) : 0;
  const floor = adaptiveProfile ? 5 : 10;

  const baselineScore = Math.max(floor, Math.min(100, Math.round(modulatedBaseline + learnedDelta)));
  const boostedScore = Math.max(
    floor,
    Math.min(100, Math.round(modulatedBaseline + learnedDelta + boostDelta))
  );

  return {
    hour: h,
    time,
    baselineScore,
    boostedScore,
    phase,
    phaseKey,
    color,
    biometricFactor,
  };
}

/**
 * Generates 24-hour energy curve points from unified energy().
 */
export function compute24HourEnergyCurve(
  routine: RoutineModel,
  boosts: BoostOption[] = [],
  biometrics?: DailyBiometrics | null,
  stepHours: number = 0.5
): EnergyPoint[] {
  const points: EnergyPoint[] = [];
  for (let h = 0; h < 24; h += stepHours) {
    const evalPt = energy(h, routine, boosts, biometrics);
    points.push({
      hour: evalPt.hour,
      time: evalPt.time,
      baselineScore: evalPt.baselineScore,
      boostedScore: evalPt.boostedScore,
      phase: evalPt.phase,
      color: evalPt.color,
    });
  }
  return points;
}

/**
 * Samples points specifically for chart canvases (e.g. CircadianWave 06:00..22:00)
 * so Skia wave geometry matches scheduling energy() identically.
 */
export function sampleEnergyWavePoints(
  routine: RoutineModel,
  startHour: number = 6,
  endHour: number = 22,
  sampleCount: number = 65,
  boosts: BoostOption[] = [],
  biometrics?: DailyBiometrics | null,
  adaptiveProfile?: AdaptiveEnergyProfile | null
): { hour: number; score: number; phaseKey: CircadianPhaseKey }[] {
  const count = Math.max(8, sampleCount);
  const span = Math.max(1, endHour - startHour);
  const out: { hour: number; score: number; phaseKey: CircadianPhaseKey }[] = [];
  for (let i = 0; i < count; i++) {
    const hour = startHour + (i / (count - 1)) * span;
    const ev = energy(hour, routine, boosts, biometrics, adaptiveProfile);
    out.push({ hour, score: ev.boostedScore, phaseKey: ev.phaseKey });
  }
  return out;
}

/**
 * Produces human-friendly live phase status text anchored strictly to unified circadian phases.
 */
export function getEnergyForecastSummary(
  hour: number,
  routine: RoutineModel,
  boosts: BoostOption[] = [],
  biometrics?: DailyBiometrics | null
): string {
  const ev = energy(hour, routine, boosts, biometrics);
  const phases = calculateCircadianPhases(routine);
  const w = normalizeRoutineProfile(routine);

  switch (ev.phaseKey) {
    case 'peak':
      return `High energy until ${phases.morningPeakFocus.end}`;
    case 'slump':
      return `Energy is low until ${phases.postprandialDip.end}`;
    case 'second_wind':
      return `Energy is good until ${phases.afternoonPeak.end}`;
    case 'cortisol':
      return `Warming up · peak at ${phases.morningPeakFocus.start}`;
    case 'wind_down':
      return `Winding down · next peak tomorrow ${phases.morningPeakFocus.start}`;
    case 'sleep':
      return `Rest hours · wake at ${decimalHourToTime(w.wakeHour)}`;
    default: {
      const toPeak = hoursForward(hour, w.peakStart);
      const toSlump = hoursForward(hour, w.slumpStart);
      const toSecond = hoursForward(hour, w.secondWindStart);
      const toSleep = hoursForward(hour, w.sleepHour);

      if (toPeak < toSleep && toPeak <= toSlump) {
        return `Next peak at ${phases.morningPeakFocus.start}`;
      }
      if (toSlump < toSleep && toSlump <= toSecond) {
        return `Steady · low energy at ${phases.postprandialDip.start}`;
      }
      if (toSecond < toSleep) {
        return `Steady until ${phases.afternoonPeak.start}`;
      }
      return `Next peak tomorrow ${phases.morningPeakFocus.start}`;
    }
  }
}

export function getCircadianStatusBanner(
  hour: number,
  routine: RoutineModel,
  boosts: BoostOption[] = [],
  biometrics?: DailyBiometrics | null
): {
  badge: string;
  sub: string;
  phaseKey: CircadianPhaseKey;
  score: number;
  color: string;
} {
  const ev = energy(hour, routine, boosts, biometrics);
  const phases = calculateCircadianPhases(routine);
  const w = normalizeRoutineProfile(routine);

  switch (ev.phaseKey) {
    case 'peak':
      return {
        badge: 'Best focus time',
        sub: `Until ${phases.morningPeakFocus.end} · good for hard work`,
        phaseKey: ev.phaseKey,
        score: ev.boostedScore,
        color: ev.color,
      };
    case 'cortisol':
      return {
        badge: 'Morning warmup',
        sub: `Best focus opens at ${phases.morningPeakFocus.start}`,
        phaseKey: ev.phaseKey,
        score: ev.boostedScore,
        color: ev.color,
      };
    case 'slump':
      return {
        badge: 'Low-energy time',
        sub: `Until ${phases.postprandialDip.end} · lighter tasks or a break`,
        phaseKey: ev.phaseKey,
        score: ev.boostedScore,
        color: ev.color,
      };
    case 'second_wind':
      return {
        badge: 'Second boost',
        sub: `Active until ${phases.afternoonPeak.end} · creative work & movement`,
        phaseKey: ev.phaseKey,
        score: ev.boostedScore,
        color: ev.color,
      };
    case 'wind_down':
      return {
        badge: 'Wind-down',
        sub: `Prepare for sleep at ${decimalHourToTime(w.sleepHour)}`,
        phaseKey: ev.phaseKey,
        score: ev.boostedScore,
        color: ev.color,
      };
    case 'sleep':
      return {
        badge: 'Rest window',
        sub: `Rest hours until ${decimalHourToTime(w.wakeHour)} wake`,
        phaseKey: ev.phaseKey,
        score: ev.boostedScore,
        color: ev.color,
      };
    default: {
      // Determine next transition target cleanly
      const nextTarget =
        hoursForward(hour, w.peakStart) < hoursForward(hour, w.slumpStart)
          ? `Best focus opens at ${phases.morningPeakFocus.start}`
          : `Low-energy time at ${phases.postprandialDip.start}`;
      return {
        badge: 'Steady energy',
        sub: nextTarget,
        phaseKey: ev.phaseKey,
        score: ev.boostedScore,
        color: ev.color,
      };
    }
  }
}

/**
 * Extracts minute intervals [startMin, endMin) for occupied tasks/events on `targetDate`
 * in `timeZone`.
 */
export function buildOccupiedIntervalsForDate(
  slots: OccupiedSlotInput[] = [],
  targetDate: string,
  timeZone: string = 'UTC'
): { start: number; end: number; title: string }[] {
  const intervals: { start: number; end: number; title: string }[] = [];

  for (const s of slots) {
    if (s.isCompleted) continue;
    if (!s.startTime) continue;

    const startParts = utcIsoToLocalParts(s.startTime, timeZone);
    if (!startParts || startParts.dateStr !== targetDate) continue;

    const startMin = startParts.minutesFromMidnight;
    let endMin = startMin + (s.durationMinutes || 30);

    if (s.endTime) {
      const endParts = utcIsoToLocalParts(s.endTime, timeZone);
      if (endParts) {
        if (endParts.dateStr === targetDate) {
          endMin = Math.max(startMin + 5, endParts.minutesFromMidnight);
        } else if (endParts.dateStr > targetDate) {
          endMin = 1439;
        }
      }
    }

    intervals.push({
      start: startMin,
      end: Math.min(1440, endMin),
      title: s.title || 'Busy',
    });
  }

  return intervals.sort((a, b) => a.start - b.start);
}

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

function scoreSlotForActivity(
  startMin: number,
  durationMin: number,
  category: CadenceActivity,
  routine: RoutineModel,
  boosts: BoostOption[],
  biometrics?: DailyBiometrics | null,
  adaptiveProfile?: AdaptiveEnergyProfile | null
): { score: number; reason: string; indicator: 'peak' | 'slump' | 'meal' | 'secondWind' } {
  const startHour = startMin / 60;
  const midMin = startMin + durationMin / 2;
  const midHour = midMin / 60;
  const evalMid = energy(midHour, routine, boosts, biometrics, adaptiveProfile);
  const w = normalizeRoutineProfile(routine);

  const inPeak = isHourInWindow(midHour, w.peakStart, w.peakEnd);
  const inSlump = isHourInWindow(midHour, w.slumpStart, w.slumpEnd);
  const inSecond = isHourInWindow(midHour, w.secondWindStart, w.secondWindEnd);
  const inWindDown = isHourInWindow(midHour, w.windDownHour, w.sleepHour);
  const startInSecond = isHourInWindow(startHour, w.secondWindStart, w.secondWindEnd);

  let score = 0;
  let reason = 'fits your daily energy curve';
  let indicator: 'peak' | 'slump' | 'meal' | 'secondWind' = 'peak';

  switch (category) {
    case 'deep_work':
    case 'learning': {
      score = (inPeak ? 120 : inSecond ? 95 : 55) + evalMid.boostedScore * 0.25 - (inSlump ? 25 : 0);
      reason = inPeak
        ? `during your best focus time (${evalMid.boostedScore}% energy)`
        : inSecond
        ? `during your second boost (${evalMid.boostedScore}% energy)`
        : `highest available energy slot (${evalMid.boostedScore}%)`;
      indicator = inSecond ? 'secondWind' : 'peak';
      break;
    }
    case 'creative_work': {
      score = (inSecond ? 120 : inPeak ? 95 : 60) + (startInSecond ? 3 : 0) + evalMid.boostedScore * 0.2;
      reason = inSecond
        ? `great time for creative work (${evalMid.boostedScore}%)`
        : inPeak
        ? `inside best focus time (${evalMid.boostedScore}%)`
        : `steady creative slot (${evalMid.boostedScore}%)`;
      indicator = inSecond ? 'secondWind' : 'peak';
      break;
    }
    case 'exercise': {
      const distFromBodyTempPeak = Math.abs(midHour - 17.5);
      score = 100 - distFromBodyTempPeak * 12 + (inSecond ? 20 : 0) + evalMid.boostedScore * 0.3;
      reason = 'late-afternoon energy for movement';
      indicator = 'secondWind';
      break;
    }
    case 'administration': {
      score = (inSlump ? 120 : 60) + (100 - evalMid.baselineScore) * 0.25 - (inPeak ? 35 : 0);
      reason = inSlump
        ? 'lighter work during your low-energy time'
        : 'steady slot keeping best focus free';
      indicator = 'slump';
      break;
    }
    case 'recovery': {
      score = (inSlump ? 115 : inWindDown ? 85 : 50) + (100 - evalMid.baselineScore) * 0.2;
      reason = inSlump ? 'good break during low-energy time' : 'restful break';
      indicator = 'slump';
      break;
    }
    case 'meals': {
      const lunchCenter = (w.wakeHour + 5.75) % 24;
      const distLunch = Math.abs(midHour - lunchCenter);
      score = 110 - distLunch * 18;
      reason = 'good midday meal break';
      indicator = 'meal';
      break;
    }
    case 'personal':
    default: {
      score = 70 + (inWindDown || midHour >= 17.5 ? 25 : 0) - (inPeak ? 20 : 0);
      reason = 'personal time outside focus hours';
      indicator = 'secondWind';
      break;
    }
  }

  // Strongly penalize wind-down / sleep hours for demanding categories
  if ((category === 'deep_work' || category === 'learning' || category === 'exercise') && inWindDown) {
    score -= 45;
  }

  // Learned rhythm: steer focus-heavy work toward hours where the user actually focuses, away from slumps
  if (
    adaptiveProfile &&
    (category === 'deep_work' || category === 'learning' || category === 'creative_work')
  ) {
    const learned = adaptiveDeltaAtHour(adaptiveProfile, midHour);
    score += learned * ADAPTIVE_SLOT_WEIGHT;
    if (learned >= 8) {
      reason = `during your usual focus hours (${evalMid.boostedScore}% energy)`;
    }
  }

  return { score, reason, indicator };
}

/**
 * Deterministic conflict-aware Best Slot Finder.
 * Always inject `nowMinutes` (current local minutes since midnight) and `currentDate`
 * so tests and runtime execution stay strictly deterministic.
 */
export function findBestSlot(params: {
  taskTitle: string;
  category: CadenceActivity;
  durationMinutes: number;
  currentDate: string;
  nowMinutes?: number;
  routine: RoutineModel;
  existingSlots?: OccupiedSlotInput[];
  biometrics?: DailyBiometrics | null;
  boosts?: BoostOption[];
  timeZone?: string;
  adaptiveProfile?: AdaptiveEnergyProfile | null;
}): BestSlotSuggestion {
  const {
    category,
    durationMinutes,
    currentDate,
    nowMinutes = 0,
    routine,
    existingSlots = [],
    biometrics,
    boosts = [],
    timeZone = 'UTC',
    adaptiveProfile = null,
  } = params;

  const duration = Math.max(5, Math.min(480, Math.round(durationMinutes || 30)));
  const w = normalizeRoutineProfile(routine);
  const occupied = buildOccupiedIntervalsForDate(existingSlots, currentDate, timeZone);

  const wakeMin = Math.round(w.wakeHour * 60);
  const sleepMinRaw = Math.round(w.sleepHour * 60);
  const wrapsMidnightSleep = sleepMinRaw <= wakeMin;
  const dayEndMin = wrapsMidnightSleep ? 24 * 60 : sleepMinRaw;

  // Snap search start forward to next 15-minute boundary after nowMinutes (never rewind into past)
  const snappedNow = Math.ceil(Math.max(0, nowMinutes) / 15) * 15;
  const inEarlyMorningNightOwlAwake = wrapsMidnightSleep && snappedNow < sleepMinRaw;
  const searchStart = inEarlyMorningNightOwlAwake ? snappedNow : Math.max(wakeMin, snappedNow);
  const effectiveWindowEnd = inEarlyMorningNightOwlAwake ? sleepMinRaw : dayEndMin;

  let bestCandidate: {
    startMin: number;
    score: number;
    reason: string;
    energyScore: number;
  } | null = null;

  for (
    let startMin = searchStart;
    startMin <= Math.min(1440 - duration, effectiveWindowEnd - duration);
    startMin += 15
  ) {
    const endMin = startMin + duration;
    const conflicts = occupied.some((occ) => intervalsOverlap(startMin, endMin, occ.start, occ.end));
    if (conflicts) continue;

    const evaluated = scoreSlotForActivity(
      startMin,
      duration,
      category,
      routine,
      boosts,
      biometrics,
      adaptiveProfile
    );
    // Earliness preference breaks ties inside the optimal phase window so tasks pack cleanly
    const finalScore = evaluated.score - startMin * 0.015;
    const midEnergy = energy((startMin + duration / 2) / 60, routine, boosts, biometrics, adaptiveProfile).boostedScore;

    if (!bestCandidate || finalScore > bestCandidate.score) {
      bestCandidate = {
        startMin,
        score: finalScore,
        reason: evaluated.reason,
        energyScore: midEnergy,
      };
    }
  }

  if (bestCandidate) {
    return {
      suggested_start_time: minutesToHHMM(bestCandidate.startMin),
      suggested_end_time: minutesToHHMM(bestCandidate.startMin + duration),
      reason: bestCandidate.reason,
      energyScore: bestCandidate.energyScore,
      hasConflictWarning: false,
    };
  }

  // Fallback if primary waking window has no gap: scan remaining hours today (>= searchStart)
  for (let startMin = searchStart; startMin <= 1440 - duration; startMin += 15) {
    const endMin = startMin + duration;
    const conflicts = occupied.some((occ) => intervalsOverlap(startMin, endMin, occ.start, occ.end));
    if (!conflicts) {
      const midEnergy = energy((startMin + duration / 2) / 60, routine, boosts, biometrics, adaptiveProfile).boostedScore;
      return {
        suggested_start_time: minutesToHHMM(startMin),
        suggested_end_time: minutesToHHMM(endMin),
        reason: 'evening open slot (daytime full)',
        energyScore: midEnergy,
        hasConflictWarning: endMin > effectiveWindowEnd,
      };
    }
  }

  // Task exceeds remaining hours today or day is 100% booked: anchor next optimal phase with warning
  const phases = calculateCircadianPhases(routine);
  const anchorTime =
    category === 'administration' || category === 'recovery'
      ? phases.postprandialDip.start
      : category === 'creative_work'
      ? phases.afternoonPeak.start
      : phases.morningPeakFocus.start;
  const anchorStartMin = parseTimeStringMinutes(anchorTime);
  return {
    suggested_start_time: anchorTime,
    suggested_end_time: minutesToHHMM(anchorStartMin + duration),
    reason: 'next open window (exceeds remaining hours today)',
    energyScore: energy((anchorStartMin + duration / 2) / 60, routine, boosts, biometrics, adaptiveProfile)
      .boostedScore,
    hasConflictWarning: true,
  };
}

function parseTimeStringMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Deterministic Circadian Replanner:
 * Re-schedules actual uncompleted tasks sequentially without overlap, shifting past `nowMinutes + overdueMinutes`
 * while matching tasks cleanly to circadian windows via unified energy().
 */
export function computeDeterministicReplan(params: {
  triggerReason: string;
  overdueMinutes: number;
  currentDate: string;
  nowMinutes?: number;
  routine: RoutineModel;
  remainingSchedule: ReplanTaskInput[];
  lockedEvents?: OccupiedSlotInput[];
  biometrics?: DailyBiometrics | null;
  boosts?: BoostOption[];
  timeZone?: string;
  adaptiveProfile?: AdaptiveEnergyProfile | null;
}): DeterministicReplanResult {
  const {
    triggerReason,
    overdueMinutes,
    currentDate,
    nowMinutes = 12 * 60,
    routine,
    remainingSchedule,
    lockedEvents = [],
    biometrics,
    boosts = [],
    timeZone = 'UTC',
    adaptiveProfile = null,
  } = params;

  const w = normalizeRoutineProfile(routine);
  const wakeMin = Math.round(w.wakeHour * 60);
  const sleepMinRaw = Math.round(w.sleepHour * 60);
  const latestEndMin = sleepMinRaw <= wakeMin ? 24 * 60 - 30 : Math.max(wakeMin + 60, sleepMinRaw - 30);
  const shiftFloor = Math.max(
    wakeMin,
    Math.min(latestEndMin, Math.ceil((nowMinutes + Math.max(0, overdueMinutes)) / 15) * 15)
  );
  const activeRemaining = (remainingSchedule || []).filter((t) => !t.isCompleted);

  if (activeRemaining.length === 0) {
    return {
      headline: triggerReason || 'Schedule updated',
      overdueText: overdueMinutes > 0 ? `${overdueMinutes} min behind` : 'Schedule clear',
      suggested_changes: [],
    };
  }

  // Seed occupied pool with locked external calendar events
  const occupied: OccupiedSlotInput[] = [...lockedEvents];
  const changes: DeterministicReplanChange[] = [];

  for (const task of activeRemaining) {
    const origParts = task.scheduledStartTime
      ? utcIsoToLocalParts(task.scheduledStartTime, timeZone)
      : null;
    const origTime = origParts ? origParts.hhmm : 'Unscheduled';
    const dur = Math.max(15, Math.min(240, task.durationMinutes || 30));
    const cat = (task.category || 'deep_work') as CadenceActivity;

    const suggestion = findBestSlot({
      taskTitle: task.title,
      category: cat,
      durationMinutes: dur,
      currentDate,
      nowMinutes: shiftFloor,
      routine,
      existingSlots: occupied,
      biometrics,
      boosts,
      timeZone,
      adaptiveProfile,
    });

    // Reserve newly placed slot so subsequent tasks do not collide
    occupied.push({
      title: task.title,
      startTime: `${currentDate}T${suggestion.suggested_start_time}:00`,
      endTime: `${currentDate}T${suggestion.suggested_end_time}:00`,
      durationMinutes: dur,
    });

    const newMin = parseTimeStringMinutes(suggestion.suggested_start_time);
    const scored = scoreSlotForActivity(newMin, dur, cat, routine, boosts, biometrics, adaptiveProfile);

    changes.push({
      taskId: task.id,
      title: task.title,
      originalStartTime: origTime,
      newStartTime: suggestion.suggested_start_time,
      reason: scored.reason,
      category: cat,
      indicator: scored.indicator,
    });
  }

  return {
    headline: triggerReason || 'Adjust remaining tasks',
    overdueText: overdueMinutes > 0 ? `${overdueMinutes} min behind` : 'Suggested adjustments',
    suggested_changes: changes,
  };
}

/**
 * Personalized peak / slump windows (HH:MM) derived from the blended curve, or null until the
 * profile is confident. Only these derived ranges may leave the device (e.g. to ai-schedule).
 */
export function computeAdaptiveEnergyWindows(
  routine: RoutineModel,
  adaptiveProfile?: AdaptiveEnergyProfile | null
): { peak: { start: string; end: string }; slump: { start: string; end: string } } | null {
  if (!adaptiveProfile || getAdaptiveLearningStatus(adaptiveProfile).mode !== 'personalized') {
    return null;
  }
  const w = normalizeRoutineProfile(routine);
  const base = Array.from({ length: 24 }, (_, h) => energy(h + 0.5, routine).baselineScore);
  const blended = applyAdaptiveProfile(base, adaptiveProfile);

  // Core waking day only, so the wake-up and bedtime troughs never read as a "slump"
  const awakeSpan = Math.max(8, hoursForward(w.wakeHour, w.sleepHour) || 16);
  const firstHour = Math.floor(w.wakeHour);
  const eligible: number[] = [];
  for (let k = 0; k < 24; k++) {
    const h = (firstHour + k) % 24;
    const offset = hoursForward(w.wakeHour, h + 0.5);
    if (offset >= 2 && offset <= awakeSpan - 2) eligible.push(h);
  }

  const windows = deriveAdaptiveWindows(blended, eligible, { peakHours: 3, slumpHours: 2 });
  if (!windows) return null;
  return {
    peak: { start: decimalHourToTime(windows.peak.startHour), end: decimalHourToTime(windows.peak.endHour) },
    slump: { start: decimalHourToTime(windows.slump.startHour), end: decimalHourToTime(windows.slump.endHour) },
  };
}
