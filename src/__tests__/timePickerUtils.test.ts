import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combineHoursMinutes,
  formatDateToHHMM,
  formatDateToYYYYMMDD,
  formatTimeForDisplay,
  parseHHMMToDate,
  parseYYYYMMDDToDate,
  splitDurationMinutes,
  validateOvernightWindow,
  validateSameDayClassWindow,
  validateSemesterDateRange,
  validateTaskWindowBeforeBedtime,
  validateWakeAndBedtime,
} from '../utils/timePickerUtils.ts';

test('Phase 2: overnight window treats end before start as crossing midnight', () => {
  const res = validateOvernightWindow('22:00', '07:00');
  assert.equal(res.valid, true);
  assert.equal(res.crossesMidnight, true);
  assert.equal(res.durationMinutes, 540);

  const same = validateOvernightWindow('22:00', '22:00');
  assert.equal(same.valid, false);
  assert.ok(same.error);
});

test('Phase 2: wake and bedtime validation supports post-midnight bedtime 00:30 with 08:00 wake', () => {
  const valid = validateWakeAndBedtime('08:00', '00:30');
  assert.equal(valid.valid, true);
  assert.equal(valid.sleepHours, 7.5);
  assert.equal(valid.crossesMidnight, true);

  const validBeforeMidnight = validateWakeAndBedtime('07:00', '23:00');
  assert.equal(validBeforeMidnight.valid, true);
  assert.equal(validBeforeMidnight.sleepHours, 8);

  const tooShort = validateWakeAndBedtime('08:00', '07:00');
  assert.equal(tooShort.valid, false);
  assert.ok(tooShort.error);
});

test('Phase 2: task window validation flags tasks ending after bedtime (including 00:30 bedtime)', () => {
  const okLate = validateTaskWindowBeforeBedtime('23:30', 45, '08:00', '00:30', true);
  assert.equal(okLate.valid, true);

  const overBedtime = validateTaskWindowBeforeBedtime('23:45', 60, '08:00', '00:30', true);
  assert.equal(overBedtime.valid, false);
  assert.match(overBedtime.error || '', /after your 00:30 bedtime/);

  const duringSleep = validateTaskWindowBeforeBedtime('02:00', 30, '08:00', '00:30', true);
  assert.equal(duringSleep.valid, false);
  assert.match(duringSleep.error || '', /sleep window/);
});

test('Phase 2: class window and semester date validation produce friendly errors', () => {
  assert.equal(validateSameDayClassWindow('10:00', '09:00').valid, false);
  assert.equal(validateSameDayClassWindow('09:00', '10:15').durationMinutes, 75);
  assert.equal(validateSemesterDateRange('2026-11-27', '2026-11-20').valid, false);
  assert.equal(validateSemesterDateRange('2026-11-27', '2026-12-20').valid, true);
});

test('Phase 2: time/date picker conversions and duration split preserve exact local values', () => {
  const dt = parseHHMMToDate('08:05');
  assert.equal(formatDateToHHMM(dt), '08:05');

  const d = parseYYYYMMDDToDate('2026-11-27');
  assert.equal(formatDateToYYYYMMDD(d), '2026-11-27');

  assert.equal(formatTimeForDisplay('00:30', true), '00:30');
  assert.equal(formatTimeForDisplay('00:30', false), '12:30 AM');
  assert.equal(formatTimeForDisplay('19:30', false), '7:30 PM');

  assert.deepEqual(splitDurationMinutes(75), { hours: 1, minutes: 15 });
  assert.equal(combineHoursMinutes(0, 0), 5);
  assert.equal(combineHoursMinutes(1, 30), 90);
});
