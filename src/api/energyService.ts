import {
  supabase,
  getAuthenticatedSupabaseUser,
} from './supabaseClient';
import {
  RoutineModel,
  DailyBiometrics,
  BoostOption,
  CircadianPhases,
  IdealMealsPlan,
  EnergyPoint,
  PhaseEmaData,
  BiometricDataSource,
} from '../types/energy';
import {
  calculateCircadianPhases,
  compute24HourEnergyCurve,
  energy,
} from '../engine/circadianEngine';
import {
  timeToDecimalHour,
  decimalHourToTime,
  getDeviceTimezone,
  getLocalDateString,
} from '../utils/timezone';
import { normalizeBiometricSource } from '../utils/taskDbMapper';
import {
  DEFAULT_WAKE_TIME,
  DEFAULT_SLEEP_TIME,
  computeSleepDurationHours,
  normalizeRoutineHHMM,
} from '../utils/routinePersistence';

export {
  timeToDecimalHour,
  decimalHourToTime,
  calculateCircadianPhases,
  compute24HourEnergyCurve,
  energy,
};

export const DEFAULT_ROUTINE: RoutineModel = {
  id: 'routine-default',
  name: 'Circadian Baseline',
  wakeTime: '06:30',
  sleepTime: '22:30',
  targetSleepHours: 8,
  morningRoutineMinutes: 45,
  eveningWindDownMinutes: 60,
  chronotype: 'MODERATE',
  caffeineCutoffHoursBeforeSleep: 9,
  caffeineCutoff: '14:00',
  windDownTime: '21:30',
  secondWindStart: '16:30',
  secondWindEnd: '18:00',
  naturalWakeTime: '06:30',
  isDefault: true,
};

/**
 * Honest unmeasured biometric baseline (never presents synthetic numbers as real wearable measurements).
 */
export const DEFAULT_BIOMETRICS: DailyBiometrics = {
  date: getLocalDateString(new Date(), getDeviceTimezone()),
  sleepHours: null,
  sleepHoursText: '--',
  hrvMs: null,
  restingHrBpm: null,
  readinessScore: null,
  source: 'unavailable',
  statusReason: 'No wearable biometrics synced yet',
};

export const DEFAULT_BOOST_OPTIONS: BoostOption[] = [
  {
    id: 'boost-sunlight',
    type: 'SUNLIGHT',
    label: 'Morning Sunlight',
    icon: '☀️',
    energyDelta: 16,
    durationMinutes: 20,
    scheduledTime: '07:15',
    isActive: true,
    impactWindowHours: 2.5,
  },
  {
    id: 'boost-caffeine',
    type: 'CAFFEINE',
    label: 'Strategic Caffeine',
    icon: '☕',
    energyDelta: 22,
    durationMinutes: 15,
    scheduledTime: '08:45',
    isActive: true,
    impactWindowHours: 4.0,
  },
  {
    id: 'boost-nap',
    type: 'POWER_NAP',
    label: 'NSDR / Power Nap',
    icon: '🧘',
    energyDelta: 18,
    durationMinutes: 20,
    scheduledTime: '13:45',
    isActive: false,
    impactWindowHours: 2.0,
  },
  {
    id: 'boost-workout',
    type: 'ZONE2_WORKOUT',
    label: 'Zone 2 Cardio / Lift',
    icon: '⚡',
    energyDelta: 24,
    durationMinutes: 45,
    scheduledTime: '17:15',
    isActive: true,
    impactWindowHours: 3.0,
  },
];

export const energyService = {
  async getCircadianModel(routine: RoutineModel = DEFAULT_ROUTINE): Promise<CircadianPhases> {
    const fetched = await this.fetchRoutine();
    return calculateCircadianPhases(fetched || routine);
  },

  async getEnergyTrend(
    dateStr: string,
    routine: RoutineModel = DEFAULT_ROUTINE,
    boosts: BoostOption[] = DEFAULT_BOOST_OPTIONS,
    biometrics?: DailyBiometrics | null
  ): Promise<EnergyPoint[]> {
    const realUser = await getAuthenticatedSupabaseUser();
    if (realUser) {
      try {
        const { data, error } = await supabase
          .from('energy_trends')
          .select('curve_points')
          .eq('user_id', realUser.id)
          .eq('date', dateStr)
          .maybeSingle();

        if (data && !error && Array.isArray(data.curve_points) && data.curve_points.length > 0) {
          return data.curve_points as EnergyPoint[];
        }
      } catch {
        // Compute directly from engine
      }
    }

    return compute24HourEnergyCurve(routine, boosts, biometrics);
  },

  async getPhaseEmasByDate(dateStr: string, routine: RoutineModel): Promise<PhaseEmaData> {
    const phases = calculateCircadianPhases(routine);
    return {
      date: dateStr,
      cortisolRiseEma: phases.cortisolAwakening.peak || phases.cortisolAwakening.start,
      peakHourEma: timeToDecimalHour(phases.morningPeakFocus.start) + 1.5,
      melatoninOnsetEma: phases.melatoninOnset.start,
      confidenceScore: 0.94,
    };
  },

  /**
   * Fetches measured/logged daily biometrics from Supabase ONLY for authenticated users.
   * Returns explicit unavailable state when no biometric telemetry exists (never fabricates 7.2/64/82).
   */
  async fetchDailyBiometrics(dateStr?: string): Promise<DailyBiometrics> {
    const today = dateStr || getLocalDateString(new Date(), getDeviceTimezone());
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      return { ...DEFAULT_BIOMETRICS, date: today };
    }

    try {
      const { data, error } = await supabase
        .from('biometrics_daily_metrics')
        .select('*')
        .eq('user_id', realUser.id)
        .eq('date', today)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data && !error) {
        const sleepHours = data.sleep_hours !== null && data.sleep_hours !== undefined ? Number(data.sleep_hours) : null;
        let sleepFormatted = '--';
        if (sleepHours !== null && Number.isFinite(sleepHours)) {
          const h = Math.floor(sleepHours);
          const m = Math.round((sleepHours - h) * 60);
          sleepFormatted = `${h}h ${String(m).padStart(2, '0')}`;
        }

        const source: BiometricDataSource = normalizeBiometricSource(data.source);

        return {
          id: data.id,
          userId: data.user_id,
          user_id: data.user_id,
          date: today,
          sleepHours,
          sleep_hours: sleepHours,
          sleepHoursText: sleepFormatted,
          hrvMs: data.hrv_ms !== null && data.hrv_ms !== undefined ? Number(data.hrv_ms) : null,
          hrv_ms: data.hrv_ms !== null && data.hrv_ms !== undefined ? Number(data.hrv_ms) : null,
          restingHrBpm:
            data.resting_hr_bpm !== null && data.resting_hr_bpm !== undefined
              ? Number(data.resting_hr_bpm)
              : null,
          resting_hr_bpm:
            data.resting_hr_bpm !== null && data.resting_hr_bpm !== undefined
              ? Number(data.resting_hr_bpm)
              : null,
          readinessScore:
            data.readiness_score !== null && data.readiness_score !== undefined
              ? Number(data.readiness_score)
              : null,
          readiness_score:
            data.readiness_score !== null && data.readiness_score !== undefined
              ? Number(data.readiness_score)
              : null,
          source,
          updatedAt: data.updated_at || undefined,
        };
      }
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[energyService] Biometrics query failed:', err);
      }
    }

    return { ...DEFAULT_BIOMETRICS, date: today };
  },

  /**
   * Retrieves the authenticated user's circadian routine, or null for guests (stores use local persistence).
   */
  async fetchRoutine(userId?: string): Promise<RoutineModel | null> {
    const realUser = await getAuthenticatedSupabaseUser();
    const targetUserId = userId && userId !== 'guest-user-12345' ? userId : realUser?.id;

    if (!targetUserId) {
      return null;
    }

    try {
      const { data, error } = await supabase
        .from('routines')
        .select('*')
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data && !error) {
        const cleanTime = (t?: string, fallback: string = '09:00') => {
          if (!t) return fallback;
          return t.length >= 5 ? t.substring(0, 5) : fallback;
        };

        const wakeTime = normalizeRoutineHHMM(data.wake_time, DEFAULT_WAKE_TIME);
        const sleepTime = normalizeRoutineHHMM(data.sleep_time, DEFAULT_SLEEP_TIME);
        const windDownTime = cleanTime(data.wind_down_time, '21:30');
        const peakStart = cleanTime(data.peak_start, '08:30');
        const peakEnd = cleanTime(data.peak_end, '11:00');
        const slumpStart = cleanTime(data.slump_start, '13:00');
        const slumpEnd = cleanTime(data.slump_end, '15:30');
        const caffeineCutoff = cleanTime(data.caffeine_cutoff, '14:00');
        const secondWindStart = cleanTime(data.second_wind_start, '16:30');
        const secondWindEnd = cleanTime(data.second_wind_end, '18:00');
        const matchesSeedDefaults =
          (wakeTime === DEFAULT_WAKE_TIME || wakeTime === '07:00') &&
          (sleepTime === DEFAULT_SLEEP_TIME || sleepTime === '23:00') &&
          (data.chronotype || 'MODERATE') === 'MODERATE';
        const isRowDefault = Boolean(data.is_default) && matchesSeedDefaults;
        const computedSleep = computeSleepDurationHours(wakeTime, sleepTime);

        return {
          id: data.id || 'routine-fetched',
          userId: data.user_id,
          user_id: data.user_id,
          name: data.name || 'Circadian Routine',
          wakeTime,
          wake_time: data.wake_time,
          sleepTime,
          sleep_time: data.sleep_time,
          windDownTime,
          wind_down_time: data.wind_down_time,
          peakStart,
          peak_start: data.peak_start,
          peakEnd,
          peak_end: data.peak_end,
          slumpStart,
          slump_start: data.slump_start,
          slumpEnd,
          slump_end: data.slump_end,
          caffeineCutoff,
          caffeine_cutoff: data.caffeine_cutoff,
          secondWindStart,
          second_wind_start: data.second_wind_start,
          secondWindEnd,
          second_wind_end: data.second_wind_end,
          selected_boosters: data.selected_boosters || ['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'],
          targetSleepHours: computedSleep,
          target_sleep_hours: computedSleep,
          morningRoutineMinutes: Number(data.morning_routine_minutes) || 45,
          eveningWindDownMinutes: Number(data.evening_wind_down_minutes) || 60,
          chronotype: data.chronotype || 'MODERATE',
          caffeineCutoffHoursBeforeSleep: Number(data.caffeine_cutoff_hours_before_sleep) || 9,
          isDefault: isRowDefault,
          updatedAt: data.updated_at || data.created_at || undefined,
          updated_at: data.updated_at || data.created_at || undefined,
        };
      }
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[energyService] fetchRoutine failed:', err);
      }
    }

    return null;
  },

  /**
   * Saves the user's personalized chronotype and sleep routine to Supabase when authenticated.
   */
  async saveRoutine(routine: RoutineModel, userId?: string): Promise<RoutineModel> {
    const realUser = await getAuthenticatedSupabaseUser();
    const targetUserId = userId && userId !== 'guest-user-12345' ? userId : realUser?.id;

    if (!targetUserId) {
      return routine;
    }

    try {
      const wakeTime = normalizeRoutineHHMM(routine.wakeTime || routine.wake_time, DEFAULT_WAKE_TIME);
      const sleepTime = normalizeRoutineHHMM(routine.sleepTime || routine.sleep_time, DEFAULT_SLEEP_TIME);
      const updatedAt = routine.updatedAt || routine.updated_at || new Date().toISOString();
      const targetSleepHours = computeSleepDurationHours(wakeTime, sleepTime);

      const payload = {
        user_id: targetUserId,
        name: routine.name || 'Personalized Circadian Routine',
        wake_time: wakeTime,
        sleep_time: sleepTime,
        target_sleep_hours: targetSleepHours,
        morning_routine_minutes: routine.morningRoutineMinutes || 45,
        evening_wind_down_minutes: routine.eveningWindDownMinutes || 60,
        chronotype: routine.chronotype || 'MODERATE',
        caffeine_cutoff_hours_before_sleep: routine.caffeineCutoffHoursBeforeSleep || 9,
        caffeine_cutoff: normalizeRoutineHHMM(routine.caffeineCutoff || routine.caffeine_cutoff, '14:00'),
        wind_down_time: normalizeRoutineHHMM(routine.windDownTime || routine.wind_down_time, '21:30'),
        peak_start: routine.peakStart || routine.peak_start || '08:30:00',
        peak_end: routine.peakEnd || routine.peak_end || '11:00:00',
        slump_start: routine.slumpStart || routine.slump_start || '13:00:00',
        slump_end: routine.slumpEnd || routine.slump_end || '15:30:00',
        second_wind_start: normalizeRoutineHHMM(routine.secondWindStart || routine.second_wind_start, '16:30'),
        second_wind_end: normalizeRoutineHHMM(routine.secondWindEnd || routine.second_wind_end, '18:00'),
        selected_boosters: routine.selected_boosters || ['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'],
        is_default: false,
        updated_at: updatedAt,
      };

      const { data, error } = await supabase
        .from('routines')
        .upsert(payload, { onConflict: 'user_id' })
        .select()
        .maybeSingle();

      if (error) {
        throw new Error(error.message || 'Failed to save routine');
      }

      if (data) {
        return {
          ...routine,
          id: data.id,
          userId: data.user_id,
          user_id: data.user_id,
          wakeTime,
          sleepTime,
          targetSleepHours,
          isDefault: false,
          updatedAt: data.updated_at || updatedAt,
          updated_at: data.updated_at || updatedAt,
          pendingSync: false,
        };
      }
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[energyService] Failed to save routine to Supabase:', err);
      }
      throw err;
    }

    return routine;
  },

  async generateIdealMeals(
    routine: RoutineModel = DEFAULT_ROUTINE,
    dateStr: string
  ): Promise<IdealMealsPlan> {
    const wakeH = timeToDecimalHour(routine.wakeTime || routine.wake_time || '06:30');
    const rawSleepH = timeToDecimalHour(routine.sleepTime || routine.sleep_time || '22:30');
    const sleepH = rawSleepH <= wakeH ? rawSleepH + 24 : rawSleepH;

    const bStart = wakeH + 1.0;
    const bEnd = wakeH + 2.0;

    const lStart = wakeH + 5.5;
    const lEnd = wakeH + 6.5;

    const dStart = sleepH - 4.0;
    const dEnd = sleepH - 2.5;

    return {
      date: dateStr,
      breakfast: {
        name: 'Breakfast',
        start: decimalHourToTime(bStart),
        end: decimalHourToTime(bEnd),
        optimalTime: decimalHourToTime(bStart + 0.5),
        guidelines: 'High protein (30g+), healthy lipids. Delay carbs to maintain morning dopamine.',
        glycemicTarget: 'LOW',
      },
      lunch: {
        name: 'Lunch',
        start: decimalHourToTime(lStart),
        end: decimalHourToTime(lEnd),
        optimalTime: decimalHourToTime(lStart + 0.5),
        guidelines: 'Fibrous greens, complex carbs, lean protein. Moderate portions avoid deep slump.',
        glycemicTarget: 'MODERATE',
      },
      dinner: {
        name: 'Dinner',
        start: decimalHourToTime(dStart),
        end: decimalHourToTime(dEnd),
        optimalTime: decimalHourToTime(dStart + 0.5),
        guidelines: 'Easily digestible, complex carbohydrates promote serotonin & sleep onset.',
        glycemicTarget: 'MODERATE',
      },
    };
  },
};
