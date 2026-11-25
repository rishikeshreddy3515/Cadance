import { describe, it, expect } from 'vitest';
import { getEnergyWindows, formatHour, normalizeHour } from '../energy-math';

describe('energy-math pure calculation engine', () => {
  describe('normalizeHour and formatHour', () => {
    it('formats round hours correctly', () => {
      expect(formatHour(6.0)).toBe('06:00');
      expect(formatHour(12.0)).toBe('12:00');
      expect(formatHour(0.0)).toBe('00:00');
    });

    it('formats fractional minutes correctly', () => {
      expect(formatHour(6.5)).toBe('06:30');
      expect(formatHour(14.25)).toBe('14:15');
      expect(formatHour(21.75)).toBe('21:45');
    });

    it('handles hour normalization wrapping across midnight', () => {
      expect(normalizeHour(25.5)).toBe(1.5);
      expect(normalizeHour(-2)).toBe(22);
    });
  });

  describe('getEnergyWindows for Morning Lark', () => {
    it('computes exact biological offsets for a 06:30 wake time', () => {
      const windows = getEnergyWindows(6.5, 'Lark');
      // Peak: +2.0h (8.5 = 08:30) to +4.5h (11.0 = 11:00)
      expect(windows.peakStart).toBe(8.5);
      expect(windows.peakEnd).toBe(11.0);
      expect(formatHour(windows.peakStart)).toBe('08:30');
      expect(formatHour(windows.peakEnd)).toBe('11:00');

      // Slump: +6.5h (13.0 = 13:00) to +9.0h (15.5 = 15:30)
      expect(windows.slumpStart).toBe(13.0);
      expect(windows.slumpEnd).toBe(15.5);
      expect(formatHour(windows.slumpStart)).toBe('13:00');
      expect(formatHour(windows.slumpEnd)).toBe('15:30');

      // Sleep: 6.5 + 16 = 22.5 (22:30)
      expect(windows.sleepHour).toBe(22.5);
      expect(formatHour(windows.sleepHour)).toBe('22:30');

      // Caffeine cutoff: 22.5 - 8.5 = 14.0 (14:00)
      expect(windows.caffeineCutoff).toBe(14.0);
      expect(formatHour(windows.caffeineCutoff)).toBe('14:00');

      // Deep work task lands inside peak window
      expect(windows.tasks.deepWork).toBeGreaterThanOrEqual(windows.peakStart);
      expect(windows.tasks.deepWork).toBeLessThanOrEqual(windows.peakEnd);

      // Admin task lands inside slump window
      expect(windows.tasks.admin).toBeGreaterThanOrEqual(windows.slumpStart);
      expect(windows.tasks.admin).toBeLessThanOrEqual(windows.slumpEnd);
    });
  });

  describe('getEnergyWindows for Steady Balancer', () => {
    it('computes exact biological offsets for a 07:00 wake time', () => {
      const windows = getEnergyWindows(7.0, 'Balancer');
      // Peak: +2.5h (9.5 = 09:30) to +5.5h (12.5 = 12:30)
      expect(windows.peakStart).toBe(9.5);
      expect(windows.peakEnd).toBe(12.5);

      // Slump: +6.5h (13.5 = 13:30) to +8.5h (15.5 = 15:30)
      expect(windows.slumpStart).toBe(13.5);
      expect(windows.slumpEnd).toBe(15.5);

      // Caffeine cutoff: (7 + 16 - 8.5) = 14.5 (14:30)
      expect(windows.caffeineCutoff).toBe(14.5);
      expect(formatHour(windows.caffeineCutoff)).toBe('14:30');
    });
  });

  describe('getEnergyWindows for Night Owl', () => {
    it('shifts peak window toward late afternoon and evening', () => {
      const windows = getEnergyWindows(9.0, 'NightOwl');
      // Peak: +6.5h (15.5 = 15:30) to +10.5h (19.5 = 19:30)
      expect(windows.peakStart).toBe(15.5);
      expect(windows.peakEnd).toBe(19.5);

      // Slump: +4.5h (13.5 = 13:30) to +6.5h (15.5 = 15:30)
      expect(windows.slumpStart).toBe(13.5);
      expect(windows.slumpEnd).toBe(15.5);

      // Sleep: 9 + 16 = 25 -> 1.0 (01:00)
      expect(windows.sleepHour).toBe(1.0);
      expect(formatHour(windows.sleepHour)).toBe('01:00');

      // Caffeine cutoff: 1.0 - 8.5 = -7.5 -> 16.5 (16:30)
      expect(windows.caffeineCutoff).toBe(16.5);
      expect(formatHour(windows.caffeineCutoff)).toBe('16:30');
    });
  });
});

