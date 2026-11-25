import { Platform, NativeModules } from 'react-native';
import { DailyBiometrics } from '../types/energy';
import { supabase, getAuthenticatedSupabaseUser } from '../api/supabaseClient';
import { useEnergyStore } from '../store/useEnergyStore';
import { getDeviceTimezone, getLocalDateString, getLocalDayUtcBounds } from '../utils/timezone';

// Safe runtime detection of react-native-health-connect (only present in custom Android dev builds)
let nativeHealthConnect: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  nativeHealthConnect = require('react-native-health-connect');
} catch {
  nativeHealthConnect = null;
}

export const getHealthConnectStatus = (): { available: boolean; reason: string } => {
  if (Platform.OS !== 'android') {
    return {
      available: false,
      reason: 'Android Health Connect is unavailable on this platform.',
    };
  }
  const hasNativeBinary = Boolean(
    nativeHealthConnect && (NativeModules.HealthConnect || NativeModules.HealthConnectManager)
  );
  if (!hasNativeBinary) {
    return {
      available: false,
      reason: 'Health Connect requires a custom Android dev build (not supported in Expo Go).',
    };
  }
  return {
    available: true,
    reason: 'Health Connect native bridge ready.',
  };
};

export const isHealthConnectAvailable = (): boolean => {
  return getHealthConnectStatus().available;
};

export const makeUnavailableBiometrics = (
  dateStr?: string,
  reason?: string
): DailyBiometrics => {
  const date = dateStr || getLocalDateString(new Date(), getDeviceTimezone());
  const status = getHealthConnectStatus();
  return {
    date,
    sleepHours: null,
    sleepHoursText: '--',
    hrvMs: null,
    restingHrBpm: null,
    readinessScore: null,
    source: 'unavailable',
    statusReason: reason || status.reason,
  };
};

export const healthConnectService = {
  /**
   * Request permissions for sleep, heart rate, and HRV if native module is present
   */
  async requestPermissions(): Promise<boolean> {
    if (!isHealthConnectAvailable()) {
      return false;
    }

    try {
      await nativeHealthConnect.initialize();
      const granted = await nativeHealthConnect.requestPermission([
        { accessType: 'read', recordType: 'SleepSession' },
        { accessType: 'read', recordType: 'HeartRate' },
        { accessType: 'read', recordType: 'HeartRateVariabilityRmssd' },
      ]);
      return Boolean(granted);
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[HealthConnect] Permission request failed:', err);
      }
      return false;
    }
  },

  /**
   * Reads real biometrics from native Health Connect when available.
   * Never fabricates fake measurements (returns explicit source: 'unavailable' otherwise).
   */
  async getDailyBiometrics(targetDate?: string): Promise<DailyBiometrics> {
    const timeZone = getDeviceTimezone();
    const dateStr = targetDate || getLocalDateString(new Date(), timeZone);
    const status = getHealthConnectStatus();

    if (!status.available) {
      return makeUnavailableBiometrics(dateStr, status.reason);
    }

    try {
      await nativeHealthConnect.initialize();
      const { startUtcIso, endUtcIso } = getLocalDayUtcBounds(dateStr, timeZone);

      let sleepHours: number | null = null;
      try {
        const sleepRes = await nativeHealthConnect.readRecords('SleepSession', {
          timeRangeFilter: {
            operator: 'between',
            startTime: startUtcIso,
            endTime: endUtcIso,
          },
        });
        if (sleepRes?.records?.length > 0) {
          const totalMs = sleepRes.records.reduce((acc: number, r: any) => {
            const start = new Date(r.startTime).getTime();
            const end = new Date(r.endTime).getTime();
            return acc + Math.max(0, end - start);
          }, 0);
          sleepHours = Math.round((totalMs / (1000 * 60 * 60)) * 10) / 10;
        }
      } catch (e) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('[HealthConnect] Error reading sleep:', e);
        }
      }

      let restingHr: number | null = null;
      try {
        const hrRes = await nativeHealthConnect.readRecords('HeartRate', {
          timeRangeFilter: {
            operator: 'between',
            startTime: startUtcIso,
            endTime: endUtcIso,
          },
        });
        if (hrRes?.records?.length > 0) {
          const allSamples = hrRes.records.flatMap((r: any) => r.samples || []);
          const valid = allSamples.filter((s: any) => typeof s.beatsPerMinute === 'number');
          if (valid.length > 0) {
            const sum = valid.reduce((acc: number, s: any) => acc + s.beatsPerMinute, 0);
            restingHr = Math.round(sum / valid.length);
          }
        }
      } catch (e) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('[HealthConnect] Error reading heart rate:', e);
        }
      }

      let hrvMs: number | null = null;
      try {
        const hrvRes = await nativeHealthConnect.readRecords('HeartRateVariabilityRmssd', {
          timeRangeFilter: {
            operator: 'between',
            startTime: startUtcIso,
            endTime: endUtcIso,
          },
        });
        if (hrvRes?.records?.length > 0) {
          const valid = hrvRes.records.filter(
            (r: any) => typeof r.heartRateVariabilityMillis === 'number'
          );
          if (valid.length > 0) {
            const sum = valid.reduce((acc: number, r: any) => acc + r.heartRateVariabilityMillis, 0);
            hrvMs = Math.round(sum / valid.length);
          }
        }
      } catch (e) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('[HealthConnect] Error reading HRV:', e);
        }
      }

      // If no wearable records exist at all for this day, return honest unavailable
      if (sleepHours === null && restingHr === null && hrvMs === null) {
        return makeUnavailableBiometrics(dateStr, 'No Health Connect records logged for today yet.');
      }

      // Compute readiness only from the signals actually measured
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
      if (restingHr !== null && restingHr > 0) {
        weightedSum += Math.min(100, Math.max(35, (65 / restingHr) * 85)) * 0.15;
        totalWeight += 0.15;
      }

      const readinessScore = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : null;
      let sleepHoursText = '--';
      if (sleepHours !== null) {
        const h = Math.floor(sleepHours);
        const m = Math.round((sleepHours - h) * 60);
        sleepHoursText = `${h}h ${String(m).padStart(2, '0')}`;
      }

      return {
        date: dateStr,
        sleepHours,
        sleepHoursText,
        hrvMs,
        restingHrBpm: restingHr,
        readinessScore,
        source: 'measured',
        statusReason: 'Measured via Android Health Connect',
      };
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[HealthConnect] Query error:', err);
      }
      return makeUnavailableBiometrics(dateStr, 'Unable to read Health Connect telemetry.');
    }
  },

  /**
   * Syncs biometrics into Zustand store and writes to Supabase ONLY if measured for an authenticated user.
   */
  async syncBiometrics(userId?: string): Promise<DailyBiometrics> {
    const biometrics = await this.getDailyBiometrics();
    useEnergyStore.setState({ dailyBiometrics: biometrics });

    if (biometrics.source !== 'measured') {
      return biometrics;
    }

    const realUser = await getAuthenticatedSupabaseUser();
    const targetUserId = userId && userId !== 'guest-user-12345' ? userId : realUser?.id;

    if (targetUserId) {
      try {
        await supabase.from('biometrics_daily_metrics').upsert(
          {
            user_id: targetUserId,
            date: biometrics.date,
            sleep_hours: biometrics.sleepHours,
            hrv_ms: biometrics.hrvMs,
            resting_hr_bpm: biometrics.restingHrBpm,
            readiness_score: biometrics.readinessScore,
            source: 'measured',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,date' }
        );
      } catch (err) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('[HealthConnect] Failed upserting measured biometrics:', err);
        }
      }
    }

    return biometrics;
  },
};
