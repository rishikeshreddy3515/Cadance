/**
 * Cadence Adaptive Energy Engine
 *
 * Pure, deterministic TypeScript (no React Native, no network, no implicit clock) that learns a
 * per-hour energy adjustment from on-device behavior and blends it into the baseline circadian curve.
 *
 *  - 24 hourly buckets, each an EWMA `delta` in [-25, +25] with a sample count and last-update stamp.
 *  - Idle hours decay back toward 0 so habits can change.
 *  - Blending ramps in by confidence (sampleCount / 5) and is smoothed with a circular 3-hour kernel.
 *
 * Raw behavior (screen time, pickups, app usage) only ever exists as HourlyBehaviorSignal inputs here
 * and in the on-device ledger; this module outputs only deltas and derived hour windows.
 */

import { getLocalTimeParts, utcIsoToLocalParts } from '../utils/timezone.ts';

export const ADAPTIVE_ALPHA = 0.18;
export const ADAPTIVE_DELTA_LIMIT = 25;
export const FULL_CONFIDENCE_SAMPLES = 5;
export const SMOOTHING_KERNEL = [0.2, 0.6, 0.2] as const;
export const DECAY_GRACE_DAYS = 7;
export const DECAY_HALF_LIFE_DAYS = 14;
const FREE_PICKUPS_PER_HOUR = 4;
const INGESTED_KEY_RETENTION_DAYS = 30;

export interface AdaptiveEnergyBucket {
  hour: number;
  delta: number;
  sampleCount: number;
  lastUpdatedIso: string | null;
}

export interface AdaptiveEnergyProfile {
  version: 1;
  buckets: AdaptiveEnergyBucket[];
}

export interface HourlyScreenUsage {
  hour: number;
  distractionMinutes: number;
  pickupCount: number;
}

/** Counters Cadence itself observes (focus timer + task store). */
export interface BehaviorCounts {
  focusCompletedMinutes: number;
  focusAbandonedCount: number;
  tasksCompletedCount: number;
  tasksDeferredCount: number;
}

export interface HourlyBehaviorSignal extends BehaviorCounts {
  hour: number;
  dateIso: string;
  distractionMinutes: number;
  pickupCount: number;
  isSleepOrClassBlock: boolean;
  /** True only when a real screen-usage provider reported this hour; zeros from a no-op provider are unknowns. */
  screenUsageKnown?: boolean;
}

/** Pending on-device counters keyed by `YYYY-MM-DDTHH` (local), applied once the hour has closed. */
export type PendingBehaviorLedger = Record<string, BehaviorCounts>;

export interface BehaviorIncrement {
  dateIso: string;
  hour: number;
  counts: Partial<BehaviorCounts>;
}

export const EMPTY_BEHAVIOR_COUNTS: BehaviorCounts = {
  focusCompletedMinutes: 0,
  focusAbandonedCount: 0,
  tasksCompletedCount: 0,
  tasksDeferredCount: 0,
};

const COUNT_FIELDS = Object.keys(EMPTY_BEHAVIOR_COUNTS) as (keyof BehaviorCounts)[];

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function nonNeg(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function isValidHour(h: unknown): h is number {
  return Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;
}

export function hourKey(dateIso: string, hour: number): string {
  return `${dateIso}T${String(hour).padStart(2, '0')}`;
}

/** Whole-day index of a `YYYY-MM-DD…` string (calendar date, timezone-free). */
function dayNumber(isoOrDate: string): number {
  const [y, m, d] = isoOrDate.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y || 1970, (m || 1) - 1, d || 1) / 86_400_000);
}

export function resetAdaptiveProfile(): AdaptiveEnergyProfile {
  return {
    version: 1,
    buckets: Array.from({ length: 24 }, (_, hour) => ({
      hour,
      delta: 0,
      sampleCount: 0,
      lastUpdatedIso: null,
    })),
  };
}

/** Validates a persisted profile (storage is a trust boundary); anything malformed resets to neutral. */
export function sanitizeAdaptiveProfile(raw: unknown): AdaptiveEnergyProfile {
  const buckets = (raw as AdaptiveEnergyProfile | null)?.buckets;
  if (!Array.isArray(buckets) || buckets.length !== 24) return resetAdaptiveProfile();
  return {
    version: 1,
    buckets: buckets.map((b, hour) => ({
      hour,
      delta: clamp(Number.isFinite(b?.delta) ? b.delta : 0, -ADAPTIVE_DELTA_LIMIT, ADAPTIVE_DELTA_LIMIT),
      sampleCount: Math.floor(nonNeg(b?.sampleCount)),
      lastUpdatedIso: typeof b?.lastUpdatedIso === 'string' ? b.lastUpdatedIso : null,
    })),
  };
}

export function decayFactorForIdleDays(idleDays: number): number {
  if (idleDays <= DECAY_GRACE_DAYS) return 1;
  return Math.pow(0.5, (idleDays - DECAY_GRACE_DAYS) / DECAY_HALF_LIFE_DAYS);
}

function decayedDelta(bucket: AdaptiveEnergyBucket, referenceDay: number): number {
  if (!bucket.lastUpdatedIso) return bucket.delta;
  return bucket.delta * decayFactorForIdleDays(referenceDay - dayNumber(bucket.lastUpdatedIso));
}

/**
 * Converts one hour of behavior into a performance observation in [-25, +25],
 * or null when the hour carries no usable evidence (no update at all).
 */
export function computeHourlyObservation(signal: HourlyBehaviorSignal): number | null {
  if (signal.isSleepOrClassBlock) return null;

  const focusMin = nonNeg(signal.focusCompletedMinutes);
  const abandoned = nonNeg(signal.focusAbandonedCount);
  const completed = nonNeg(signal.tasksCompletedCount);
  const deferred = nonNeg(signal.tasksDeferredCount);
  const distraction = nonNeg(signal.distractionMinutes);
  const pickups = nonNeg(signal.pickupCount);
  const excessPickups = Math.max(0, pickups - FREE_PICKUPS_PER_HOUR);

  const hasCadenceActivity = focusMin > 0 || abandoned > 0 || completed > 0 || deferred > 0;
  // Laptop blind spot: a quiet phone alone may mean sleep, class, or laptop work, so it is not evidence.
  if (!hasCadenceActivity && distraction === 0 && excessPickups === 0) return null;

  let obs = 0;
  obs += (Math.min(focusMin, 60) / 60) * 15;
  obs += Math.min(completed * 4, 8);
  if (signal.screenUsageKnown && focusMin >= 25 && pickups <= 1) obs += 5;
  obs -= (Math.min(distraction, 30) / 30) * 15;
  obs -= Math.min(excessPickups * 1.5, 6);
  obs -= Math.min(abandoned * 6, 12);
  obs -= Math.min(deferred * 4, 8);

  return clamp(obs, -ADAPTIVE_DELTA_LIMIT, ADAPTIVE_DELTA_LIMIT);
}

/** One online EWMA step (with idle decay of the prior) for the signal's hour. */
export function updateAdaptiveProfile(
  profile: AdaptiveEnergyProfile,
  signal: HourlyBehaviorSignal
): AdaptiveEnergyProfile {
  if (!isValidHour(signal.hour)) return profile;
  const obs = computeHourlyObservation(signal);
  if (obs === null) return profile;

  const bucket = profile.buckets[signal.hour];
  const prior = decayedDelta(bucket, dayNumber(signal.dateIso));
  const delta = clamp(
    (1 - ADAPTIVE_ALPHA) * prior + ADAPTIVE_ALPHA * obs,
    -ADAPTIVE_DELTA_LIMIT,
    ADAPTIVE_DELTA_LIMIT
  );

  const buckets = profile.buckets.slice();
  buckets[signal.hour] = {
    hour: signal.hour,
    delta,
    sampleCount: bucket.sampleCount + 1,
    lastUpdatedIso: `${hourKey(signal.dateIso, signal.hour)}:00:00`,
  };
  return { version: 1, buckets };
}

export interface AdaptiveIngestState {
  profile: AdaptiveEnergyProfile;
  ingestedKeys: string[];
}

/** Applies each `dateIso + hour` at most once, so re-syncing never double-counts. */
export function ingestHourlySignals(
  state: AdaptiveIngestState,
  signals: HourlyBehaviorSignal[]
): AdaptiveIngestState & { appliedCount: number } {
  const seen = new Set(state.ingestedKeys);
  let profile = state.profile;
  let appliedCount = 0;

  for (const signal of signals) {
    if (!isValidHour(signal.hour)) continue;
    const key = hourKey(signal.dateIso, signal.hour);
    if (seen.has(key)) continue;
    seen.add(key);
    const next = updateAdaptiveProfile(profile, signal);
    if (next !== profile) appliedCount++;
    profile = next;
  }

  const keys = [...seen].sort();
  const cutoffDay = keys.length ? dayNumber(keys[keys.length - 1]) - INGESTED_KEY_RETENTION_DAYS : 0;
  return {
    profile,
    ingestedKeys: keys.filter((k) => dayNumber(k) >= cutoffDay),
    appliedCount,
  };
}

const smoothedCache = new WeakMap<AdaptiveEnergyProfile, readonly number[]>();

/**
 * Effective per-hour delta: decayed (relative to the profile's newest observation, so it stays
 * deterministic), scaled by confidence, then smoothed with the circular [0.2, 0.6, 0.2] kernel.
 */
export function computeSmoothedAdaptiveDeltas(profile: AdaptiveEnergyProfile): readonly number[] {
  const cached = smoothedCache.get(profile);
  if (cached) return cached;

  const stamps = profile.buckets.filter((b) => b.lastUpdatedIso).map((b) => dayNumber(b.lastUpdatedIso!));
  const referenceDay = stamps.length ? Math.max(...stamps) : 0;

  const effective = Array.from({ length: 24 }, (_, h) => {
    const b = profile.buckets[h];
    if (!b) return 0;
    const confidence = Math.min(1, b.sampleCount / FULL_CONFIDENCE_SAMPLES);
    return confidence * decayedDelta(b, referenceDay);
  });

  const [kPrev, kSelf, kNext] = SMOOTHING_KERNEL;
  const smoothed = Object.freeze(
    effective.map((v, h) => kPrev * effective[(h + 23) % 24] + kSelf * v + kNext * effective[(h + 1) % 24])
  );
  smoothedCache.set(profile, smoothed);
  return smoothed;
}

/** Continuous learned delta at a decimal hour (linear between bucket centers, so the wave has no steps). */
export function adaptiveDeltaAtHour(
  profile: AdaptiveEnergyProfile | null | undefined,
  decimalHour: number
): number {
  if (!profile) return 0;
  const s = computeSmoothedAdaptiveDeltas(profile);
  const p = (((decimalHour - 0.5) % 24) + 24) % 24;
  const i = Math.floor(p);
  const t = p - i;
  return s[i] + (s[(i + 1) % 24] - s[i]) * t;
}

/** Blends 24 baseline hourly scores with the learned profile. */
export function applyAdaptiveProfile(
  baseHourlyScores: readonly number[],
  profile: AdaptiveEnergyProfile
): number[] {
  const s = computeSmoothedAdaptiveDeltas(profile);
  return baseHourlyScores.map((base, h) => clamp(Math.round(base + (s[h % 24] ?? 0)), 5, 100));
}

export interface HourWindow {
  startHour: number;
  endHour: number;
}

/**
 * Best (peak) and worst (slump) contiguous windows over `eligibleHours`,
 * which must be listed in day order (e.g. starting from wake, wrapping midnight).
 */
export function deriveAdaptiveWindows(
  hourlyScores: readonly number[],
  eligibleHours: readonly number[],
  opts: { peakHours?: number; slumpHours?: number } = {}
): { peak: HourWindow; slump: HourWindow } | null {
  const best = (len: number, pickMax: boolean): HourWindow | null => {
    let out: HourWindow | null = null;
    let outMean = 0;
    for (let i = 0; i + len <= eligibleHours.length; i++) {
      const run = eligibleHours.slice(i, i + len);
      if (run.some((h, j) => j > 0 && h !== (run[j - 1] + 1) % 24)) continue;
      const mean = run.reduce((sum, h) => sum + (hourlyScores[h] ?? 0), 0) / len;
      if (!out || (pickMax ? mean > outMean : mean < outMean)) {
        out = { startHour: run[0], endHour: (run[0] + len) % 24 };
        outMean = mean;
      }
    }
    return out;
  };

  const peak = best(opts.peakHours ?? 3, true);
  const slump = best(opts.slumpHours ?? 2, false);
  return peak && slump ? { peak, slump } : null;
}

export type AdaptiveLearningMode = 'none' | 'learning' | 'personalized';

/** `days` is exact: each bucket gets at most one sample per calendar day. */
export function getAdaptiveLearningStatus(
  profile: AdaptiveEnergyProfile | null | undefined
): { mode: AdaptiveLearningMode; days: number } {
  const maxSamples = profile ? Math.max(0, ...profile.buckets.map((b) => b.sampleCount)) : 0;
  const days = Math.min(FULL_CONFIDENCE_SAMPLES, maxSamples);
  return {
    mode: days === 0 ? 'none' : days >= FULL_CONFIDENCE_SAMPLES ? 'personalized' : 'learning',
    days,
  };
}

// ============================================================================
// On-device behavior ledger helpers
// ============================================================================

/** Adds (or, with negative counts, subtracts) increments; counters never go below 0. */
export function addBehaviorCounts(
  ledger: PendingBehaviorLedger,
  increments: BehaviorIncrement[]
): PendingBehaviorLedger {
  if (increments.length === 0) return ledger;
  const next = { ...ledger };
  for (const inc of increments) {
    if (!isValidHour(inc.hour)) continue;
    const key = hourKey(inc.dateIso, inc.hour);
    const cur = next[key] ?? EMPTY_BEHAVIOR_COUNTS;
    const merged = { ...cur };
    for (const f of COUNT_FIELDS) merged[f] = Math.max(0, cur[f] + (inc.counts[f] ?? 0));
    next[key] = merged;
  }
  return next;
}

export function negateBehaviorIncrements(increments: BehaviorIncrement[]): BehaviorIncrement[] {
  return increments.map((inc) => ({
    ...inc,
    counts: Object.fromEntries(
      Object.entries(inc.counts).map(([k, v]) => [k, -(v ?? 0)])
    ) as Partial<BehaviorCounts>,
  }));
}

/** Splits a focus interval into completed minutes per local hour. */
export function splitIntervalIntoLocalHours(
  startMs: number,
  endMs: number,
  timeZone: string
): BehaviorIncrement[] {
  const minutesByKey = new Map<string, { dateIso: string; hour: number; minutes: number }>();
  let cursor = startMs;
  for (let guard = 0; cursor < endMs && guard < 72; guard++) {
    const p = getLocalTimeParts(new Date(cursor), timeZone);
    const msToNextHour = ((60 - p.minute) * 60 - p.second) * 1000 - (cursor % 1000);
    const segEnd = Math.min(endMs, cursor + Math.max(1000, msToNextHour));
    const hour = p.hour % 24;
    const key = hourKey(p.dateStr, hour);
    const slot = minutesByKey.get(key) ?? { dateIso: p.dateStr, hour, minutes: 0 };
    slot.minutes += (segEnd - cursor) / 60_000;
    minutesByKey.set(key, slot);
    cursor = segEnd;
  }
  return [...minutesByKey.values()]
    .map((s) => ({ dateIso: s.dateIso, hour: s.hour, counts: { focusCompletedMinutes: Math.round(s.minutes) } }))
    .filter((inc) => (inc.counts.focusCompletedMinutes ?? 0) > 0);
}

export interface TaskBehaviorSnapshot {
  isCompleted?: boolean;
  completedAt?: string | null;
  scheduledStartTime?: string | null;
}

/**
 * Behavior evidence from one task edit:
 *  - completed → +1 at completedAt; un-completed → −1 at the old completedAt
 *  - deferred → +1 at the old start hour, only if that slot had already started (moving a future
 *    task says nothing about the hour) and the new start is later or cleared, in a different hour.
 */
export function deriveTaskBehaviorIncrements(
  prev: TaskBehaviorSnapshot | null | undefined,
  next: TaskBehaviorSnapshot,
  nowMs: number,
  timeZone: string
): BehaviorIncrement[] {
  if (!prev) return [];
  const out: BehaviorIncrement[] = [];
  const slotOf = (iso: string) => {
    const p = utcIsoToLocalParts(iso, timeZone);
    return p ? { dateIso: p.dateStr, hour: p.hour % 24 } : null;
  };

  if (!prev.isCompleted && next.isCompleted) {
    const slot = slotOf(next.completedAt || new Date(nowMs).toISOString());
    if (slot) out.push({ ...slot, counts: { tasksCompletedCount: 1 } });
  } else if (prev.isCompleted && !next.isCompleted && prev.completedAt) {
    const slot = slotOf(prev.completedAt);
    if (slot) out.push({ ...slot, counts: { tasksCompletedCount: -1 } });
  }

  const prevStart = prev.scheduledStartTime;
  if (!prev.isCompleted && !next.isCompleted && prevStart) {
    const prevMs = Date.parse(prevStart);
    if (Number.isFinite(prevMs) && prevMs <= nowMs) {
      const nextStart = next.scheduledStartTime;
      const nextMs = nextStart ? Date.parse(nextStart) : NaN;
      const prevSlot = slotOf(prevStart);
      const nextSlot = nextStart ? slotOf(nextStart) : null;
      const movedLater = !nextStart || (Number.isFinite(nextMs) && nextMs > prevMs);
      const leftHour =
        !nextSlot || !prevSlot || nextSlot.dateIso !== prevSlot.dateIso || nextSlot.hour !== prevSlot.hour;
      if (prevSlot && movedLater && leftHour) {
        out.push({ ...prevSlot, counts: { tasksDeferredCount: 1 } });
      }
    }
  }

  return out;
}

/** Signals for hours that have closed (strictly before now) and were not ingested yet. */
export function buildClosedHourSignals(params: {
  ledger: PendingBehaviorLedger;
  usageByDate: Record<string, HourlyScreenUsage[]>;
  nowDateIso: string;
  nowHour: number;
  ingestedKeys: string[];
  isBlocked: (dateIso: string, hour: number) => boolean;
  screenUsageKnown: boolean;
}): HourlyBehaviorSignal[] {
  const nowKey = hourKey(params.nowDateIso, params.nowHour);
  const ingested = new Set(params.ingestedKeys);
  const usage = new Map<string, HourlyScreenUsage>();
  for (const [dateIso, rows] of Object.entries(params.usageByDate)) {
    for (const row of rows || []) {
      if (isValidHour(row?.hour)) usage.set(hourKey(dateIso, row.hour), row);
    }
  }

  const keys = [...new Set([...Object.keys(params.ledger), ...usage.keys()])].sort();
  const out: HourlyBehaviorSignal[] = [];
  for (const key of keys) {
    if (key >= nowKey || ingested.has(key)) continue;
    const dateIso = key.slice(0, 10);
    const hour = Number(key.slice(11, 13));
    const counts = params.ledger[key] ?? EMPTY_BEHAVIOR_COUNTS;
    const u = usage.get(key);
    out.push({
      dateIso,
      hour,
      ...counts,
      distractionMinutes: nonNeg(u?.distractionMinutes),
      pickupCount: nonNeg(u?.pickupCount),
      isSleepOrClassBlock: params.isBlocked(dateIso, hour),
      screenUsageKnown: params.screenUsageKnown,
    });
  }
  return out;
}
