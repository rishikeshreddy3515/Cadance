import { shiftDateString } from './timezone.ts';

export interface ActiveFocusSession {
  id: string;
  taskId: string | null;
  taskTitle: string;
  plannedMinutes: number;
  status: 'running' | 'paused';
  startedAtMs: number;
  runningSinceMs: number | null;
  accumulatedMs: number;
}

export interface FocusStats {
  totalFocusedMinutes: number;
  todayDateStr: string;
  todayFocusedMinutes: number;
  completedSessionsCount: number;
  currentStreakDays: number;
  lastFocusedDateStr: string | null;
}

export function createInitialFocusStats(todayDateStr: string): FocusStats {
  return {
    totalFocusedMinutes: 0,
    todayDateStr,
    todayFocusedMinutes: 0,
    completedSessionsCount: 0,
    currentStreakDays: 0,
    lastFocusedDateStr: null,
  };
}

export function normalizeFocusStatsForDate(
  stats: FocusStats,
  todayDateStr: string
): FocusStats {
  if (stats.todayDateStr === todayDateStr) return stats;
  const yesterdayStr = shiftDateString(todayDateStr, -1);
  const streakAlive =
    stats.lastFocusedDateStr === todayDateStr ||
    stats.lastFocusedDateStr === yesterdayStr;

  return {
    ...stats,
    todayDateStr,
    todayFocusedMinutes: 0,
    currentStreakDays: streakAlive ? stats.currentStreakDays : 0,
  };
}

export function computeFocusElapsedMs(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): number {
  const baseMs = Math.max(0, session.accumulatedMs || 0);
  if (session.status === 'running' && typeof session.runningSinceMs === 'number') {
    return baseMs + Math.max(0, nowMs - session.runningSinceMs);
  }
  return baseMs;
}

export function computeFocusRemainingMs(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): number {
  const targetMs = Math.max(1, session.plannedMinutes) * 60_000;
  return Math.max(0, targetMs - computeFocusElapsedMs(session, nowMs));
}

export function computeFocusProgressRatio(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): number {
  const targetMs = Math.max(1, session.plannedMinutes) * 60_000;
  return Math.max(0, Math.min(1, computeFocusElapsedMs(session, nowMs) / targetMs));
}

export function pauseFocusSession(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): ActiveFocusSession {
  if (session.status === 'paused') return session;
  return {
    ...session,
    status: 'paused',
    accumulatedMs: computeFocusElapsedMs(session, nowMs),
    runningSinceMs: null,
  };
}

export function resumeFocusSession(
  session: ActiveFocusSession,
  nowMs: number = Date.now()
): ActiveFocusSession {
  if (session.status === 'running') return session;
  return {
    ...session,
    status: 'running',
    runningSinceMs: nowMs,
  };
}

export function formatDurationMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function recordCompletedFocusStats(
  prevRaw: FocusStats,
  elapsedMs: number,
  todayDateStr: string
): FocusStats {
  const prev = normalizeFocusStatsForDate(prevRaw, todayDateStr);
  const loggedMinutes =
    elapsedMs >= 30_000 ? Math.max(1, Math.round(elapsedMs / 60_000)) : 0;

  if (loggedMinutes <= 0) {
    return prev;
  }

  const yesterdayStr = shiftDateString(todayDateStr, -1);
  let nextStreak = prev.currentStreakDays;
  if (prev.lastFocusedDateStr === todayDateStr) {
    nextStreak = Math.max(1, prev.currentStreakDays);
  } else if (prev.lastFocusedDateStr === yesterdayStr) {
    nextStreak = prev.currentStreakDays + 1;
  } else {
    nextStreak = 1;
  }

  return {
    totalFocusedMinutes: prev.totalFocusedMinutes + loggedMinutes,
    todayDateStr,
    todayFocusedMinutes: prev.todayFocusedMinutes + loggedMinutes,
    completedSessionsCount: prev.completedSessionsCount + 1,
    currentStreakDays: nextStreak,
    lastFocusedDateStr: todayDateStr,
  };
}
