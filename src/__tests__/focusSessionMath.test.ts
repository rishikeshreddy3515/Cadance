import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFocusElapsedMs,
  computeFocusProgressRatio,
  computeFocusRemainingMs,
  createInitialFocusStats,
  formatDurationMMSS,
  pauseFocusSession,
  recordCompletedFocusStats,
  resumeFocusSession,
  type ActiveFocusSession,
} from '../utils/focusSessionMath.ts';

test('Focus Timer Math: tracks elapsed & remaining across pause, resume, and background gap', () => {
  const t0 = 1_700_000_000_000;
  const session: ActiveFocusSession = {
    id: 'f1',
    taskId: 't1',
    taskTitle: 'Read research paper',
    plannedMinutes: 25,
    status: 'running',
    startedAtMs: t0,
    runningSinceMs: t0,
    accumulatedMs: 0,
  };

  // App backgrounded 10 minutes -> exact elapsed without timer drift
  const t10m = t0 + 10 * 60_000;
  assert.equal(computeFocusElapsedMs(session, t10m), 600_000);
  assert.equal(computeFocusRemainingMs(session, t10m), 900_000);
  assert.equal(formatDurationMMSS(900_000), '15:00');
  assert.equal(computeFocusProgressRatio(session, t10m), 0.4);

  // Pause for 5 minutes
  const paused = pauseFocusSession(session, t10m);
  const t15m = t10m + 5 * 60_000;
  assert.equal(computeFocusElapsedMs(paused, t15m), 600_000);
  assert.equal(computeFocusRemainingMs(paused, t15m), 900_000);

  // Resume for final 15 minutes
  const resumed = resumeFocusSession(paused, t15m);
  const tDone = t15m + 15 * 60_000;
  assert.equal(computeFocusElapsedMs(resumed, tDone), 1_500_000);
  assert.equal(computeFocusRemainingMs(resumed, tDone), 0);
  assert.equal(formatDurationMMSS(0), '00:00');
});

test('Focus Stats: updates daily totals and day streaks accurately across day rollover', () => {
  let stats = createInitialFocusStats('2026-11-24');
  stats = recordCompletedFocusStats(stats, 25 * 60_000, '2026-11-24');
  assert.equal(stats.todayFocusedMinutes, 25);
  assert.equal(stats.totalFocusedMinutes, 25);
  assert.equal(stats.completedSessionsCount, 1);
  assert.equal(stats.currentStreakDays, 1);

  // Next consecutive day keeps incrementing streak and resets today minutes
  stats = recordCompletedFocusStats(stats, 15 * 60_000, '2026-11-25');
  assert.equal(stats.todayDateStr, '2026-11-25');
  assert.equal(stats.todayFocusedMinutes, 15);
  assert.equal(stats.totalFocusedMinutes, 40);
  assert.equal(stats.currentStreakDays, 2);

  // Skipping a day resets streak back to 1 on next focus block
  stats = recordCompletedFocusStats(stats, 20 * 60_000, '2026-11-27');
  assert.equal(stats.currentStreakDays, 1);
  assert.equal(stats.todayFocusedMinutes, 20);
  assert.equal(stats.totalFocusedMinutes, 60);
});
