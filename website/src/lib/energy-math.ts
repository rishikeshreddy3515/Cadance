/**
 * Pure, deterministic mathematical model for circadian energy window estimation.
 * Used for both the 24-hour SVG curve and dynamic sample task chip placement.
 */

export type Chronotype = 'Lark' | 'Balancer' | 'NightOwl';

export interface EnergyWindows {
  wakeHour: number;
  sleepHour: number;
  chronotype: Chronotype;
  peakStart: number;
  peakEnd: number;
  slumpStart: number;
  slumpEnd: number;
  secondWindStart: number;
  secondWindEnd: number;
  caffeineCutoff: number;
  // Computed start times for the 3 signature tasks
  tasks: {
    deepWork: number; // Scheduled into Peak Focus
    meeting: number;  // Scheduled into Second Wind / Transition
    admin: number;    // Scheduled into Afternoon Slump
  };
}

/**
 * Normalizes an hour into [0, 24) range
 */
export function normalizeHour(hour: number): number {
  return ((hour % 24) + 24) % 24;
}

/**
 * Formats a decimal hour (e.g. 8.5) into HH:MM (e.g. "08:30")
 */
export function formatHour(decimalHour: number): string {
  const norm = normalizeHour(decimalHour);
  const h = Math.floor(norm);
  const m = Math.round((norm - h) * 60);
  const adjustedH = m === 60 ? (h + 1) % 24 : h;
  const adjustedM = m === 60 ? 0 : m;
  return `${String(adjustedH).padStart(2, '0')}:${String(adjustedM).padStart(2, '0')}`;
}

/**
 * Calculates biological focus peaks, dips, and task placements given a wake time and chronotype.
 * Aligned directly with mobile `src/engine/circadianEngine.ts`:
 * - Lark (EARLY_BIRD): peak +2.0h..+4.5h, dip +6.5h..+9.0h, second wind +10.0h..+11.5h
 * - Balancer (MODERATE): peak +2.5h..+5.5h, dip +6.5h..+8.5h, second wind +9.5h..+12.0h
 * - Night Owl (NIGHT_OWL): peak +6.5h..+10.5h, dip +4.5h..+6.5h, second wind +11.0h..+13.0h
 * - Caffeine cutoff = sleep time minus 8.5h
 */
export function getEnergyWindows(wakeHour: number, chronotype: Chronotype): EnergyWindows {
  // Assume a standard adult baseline of 16h awake, 8h sleep
  const sleepHour = normalizeHour(wakeHour + 16.0);

  let peakStart: number;
  let peakEnd: number;
  let slumpStart: number;
  let slumpEnd: number;
  let secondWindStart: number;
  let secondWindEnd: number;

  switch (chronotype) {
    case 'Lark':
      peakStart = normalizeHour(wakeHour + 2.0);
      peakEnd = normalizeHour(wakeHour + 4.5);
      slumpStart = normalizeHour(wakeHour + 6.5);
      slumpEnd = normalizeHour(wakeHour + 9.0);
      secondWindStart = normalizeHour(wakeHour + 10.0);
      secondWindEnd = normalizeHour(wakeHour + 11.5);
      break;
    case 'Balancer':
      peakStart = normalizeHour(wakeHour + 2.5);
      peakEnd = normalizeHour(wakeHour + 5.5);
      slumpStart = normalizeHour(wakeHour + 6.5);
      slumpEnd = normalizeHour(wakeHour + 8.5);
      secondWindStart = normalizeHour(wakeHour + 9.5);
      secondWindEnd = normalizeHour(wakeHour + 12.0);
      break;
    case 'NightOwl':
      peakStart = normalizeHour(wakeHour + 6.5);
      peakEnd = normalizeHour(wakeHour + 10.5);
      slumpStart = normalizeHour(wakeHour + 4.5);
      slumpEnd = normalizeHour(wakeHour + 6.5);
      secondWindStart = normalizeHour(wakeHour + 11.0);
      secondWindEnd = normalizeHour(wakeHour + 13.0);
      break;
  }

  // Caffeine cutoff: sleep time - 8.5 hours (matches circadianEngine default)
  const caffeineCutoff = normalizeHour(sleepHour - 8.5);

  // Position tasks comfortably inside their target window
  const deepWork = normalizeHour(peakStart + 0.3);
  const admin = normalizeHour(slumpStart + 0.5);
  const meeting = normalizeHour(secondWindStart + 0.4);

  return {
    wakeHour,
    sleepHour,
    chronotype,
    peakStart,
    peakEnd,
    slumpStart,
    slumpEnd,
    secondWindStart,
    secondWindEnd,
    caffeineCutoff,
    tasks: {
      deepWork,
      meeting,
      admin,
    },
  };
}

