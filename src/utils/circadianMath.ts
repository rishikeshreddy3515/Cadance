import type { RoutineModel, CircadianPhases } from '../types/energy.ts';

/**
 * Time utility functions
 */
export const timeToDecimalHour = (timeStr: string): number => {
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) + (m || 0) / 60;
};

export const decimalHourToTime = (hour: number): string => {
  const normalized = (hour + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.round((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Compute mathematical circadian phases anchored to wakeTime & sleepTime
 */
export const calculateCircadianPhases = (routine: RoutineModel): CircadianPhases => {
  const wakeH = timeToDecimalHour(routine.wakeTime || routine.wake_time || '06:30');
  const sleepH = timeToDecimalHour(routine.sleepTime || routine.sleep_time || '22:30');

  // Cortisol awakening response: wake to +1.5h
  const cortisolStart = wakeH;
  const cortisolEnd = wakeH + 1.5;
  const cortisolPeak = wakeH + 0.75;

  // Personalized or calculated morning peak focus
  const morningPeakStart = routine.peakStart || routine.peak_start
    ? timeToDecimalHour(routine.peakStart || routine.peak_start!)
    : wakeH + 2.5;
  const morningPeakEnd = routine.peakEnd || routine.peak_end
    ? timeToDecimalHour(routine.peakEnd || routine.peak_end!)
    : wakeH + 5.5;

  // Personalized or calculated postprandial dip
  const dipStart = routine.slumpStart || routine.slump_start
    ? timeToDecimalHour(routine.slumpStart || routine.slump_start!)
    : wakeH + 6.5;
  const dipEnd = routine.slumpEnd || routine.slump_end
    ? timeToDecimalHour(routine.slumpEnd || routine.slump_end!)
    : wakeH + 8.5;

  // Afternoon secondary peak (second wind)
  const afternoonPeakStart = routine.secondWindStart || routine.second_wind_start
    ? timeToDecimalHour(routine.secondWindStart || routine.second_wind_start!)
    : wakeH + 9.5;
  const afternoonPeakEnd = routine.secondWindEnd || routine.second_wind_end
    ? timeToDecimalHour(routine.secondWindEnd || routine.second_wind_end!)
    : wakeH + 12.0;

  // Melatonin onset: 2 hours prior to sleepTime
  const melatoninStart = sleepH - 2.0;
  const melatoninEnd = sleepH;

  return {
    cortisolAwakening: {
      name: 'Cortisol Awakening Response',
      start: decimalHourToTime(cortisolStart),
      end: decimalHourToTime(cortisolEnd),
      peak: decimalHourToTime(cortisolPeak),
      description: 'Morning cortisol surge anchors biological clock & clears sleep inertia.',
      category: 'TRANSITION',
      color: '#10B981',
    },
    morningPeakFocus: {
      name: 'Peak Cognitive Bandwidth',
      start: decimalHourToTime(morningPeakStart),
      end: decimalHourToTime(morningPeakEnd),
      description: 'Maximum prefrontal cortex alertness; ideal for complex problem solving.',
      category: 'PEAK',
      color: '#38BDF8',
    },
    postprandialDip: {
      name: 'Circadian Postprandial Trough',
      start: decimalHourToTime(dipStart),
      end: decimalHourToTime(dipEnd),
      description: 'Adenosine load dip and digestive blood diversion; schedule admin or rest.',
      category: 'DIP',
      color: '#F59E0B',
    },
    afternoonPeak: {
      name: 'Physical & Creative Rebound',
      start: decimalHourToTime(afternoonPeakStart),
      end: decimalHourToTime(afternoonPeakEnd),
      description: 'Peak body temperature, reaction speed, and physical endurance.',
      category: 'PEAK',
      color: '#06B6D4',
    },
    melatoninOnset: {
      name: 'Dim Light Melatonin Onset',
      start: decimalHourToTime(melatoninStart),
      end: decimalHourToTime(melatoninEnd),
      description: 'Pineal gland initiates melatonin synthesis; restrict blue photons.',
      category: 'RECOVERY',
      color: '#818CF8',
    },
    sleepWindow: {
      name: 'Sleep & Neuro-Restoration',
      start: decimalHourToTime(sleepH),
      end: decimalHourToTime(wakeH),
      description: 'Glymphatic waste clearance, cellular repair, and memory consolidation.',
      category: 'RECOVERY',
      color: '#475569',
    },
  };
};
