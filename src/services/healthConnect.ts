import { Platform, NativeModules, Linking } from 'react-native';
import { DailyBiometrics } from '../types/energy';
import { supabase, getAuthenticatedSupabaseUser } from '../api/supabaseClient';
import { useEnergyStore } from '../store/useEnergyStore';
import { deriveBiometricsFromSamples } from '../utils/biometricAdjustment';
import { CONNECTED_SOURCES_KEY } from './syncService';
import { storage } from '../utils/storage';
import {
  getDeviceTimezone,
  getLocalDateString,
  getLocalDayUtcBounds,
  shiftDateString,
} from '../utils/timezone';

// Safe runtime detection of react-native-health-connect (only present in custom Android dev builds)
let nativeHealthConnect: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  nativeHealthConnect = require('react-native-health-connect');
} catch {
  nativeHealthConnect = null;
}

export type HealthConnectAvailability =
  | 'available'
  | 'missing_app'
  | 'needs_update'
  | 'unsupported_platform'
  | 'missing_native_build';

export interface HealthConnectStatusDetail {
  available: boolean;
  state: HealthConnectAvailability;
  reason: string;
}

export interface HealthConnectPermissionResult {
  grantedAny: boolean;
  grantedAll: boolean;
  grantedTypes: string[];
  deniedTypes: string[];
  message: string;
}

const REQUIRED_HC_PERMISSIONS = [
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'read', recordType: 'HeartRateVariabilityRmssd' },
] as const;

export const getHealthConnectStatus = (): HealthConnectStatusDetail => {
  if (Platform.OS !== 'android') {
    return {
      available: false,
      state: 'unsupported_platform',
      reason: 'Android Health Connect is unavailable on this platform.',
    };
  }
  const hasNativeBinary = Boolean(
    nativeHealthConnect && (NativeModules.HealthConnect || NativeModules.HealthConnectManager)
  );
  if (!hasNativeBinary) {
    return {
      available: false,
      state: 'missing_native_build',
      reason: 'Health Connect requires a custom Android dev build (not supported in Expo Go).',
    };
  }
  return {
    available: true,
    state: 'available',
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
   * Checks live Health Connect SDK provider availability (installed / needs update / unavailable).
   */
  async checkAvailability(): Promise<HealthConnectStatusDetail> {
    const base = getHealthConnectStatus();
    if (!base.available || !nativeHealthConnect?.getSdkStatus) {
      return base;
    }

    try {
      const sdkStatus = await nativeHealthConnect.getSdkStatus();
      const constants = nativeHealthConnect.SdkAvailabilityStatus || {
        SDK_UNAVAILABLE: 1,
        SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
        SDK_AVAILABLE: 3,
      };
      if (sdkStatus === constants.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
        return {
          available: false,
          state: 'needs_update',
          reason: 'Health Connect app requires an update from Google Play.',
        };
      }
      if (sdkStatus === constants.SDK_UNAVAILABLE) {
        return {
          available: false,
          state: 'missing_app',
          reason: 'Health Connect app is not installed on this Android device.',
        };
      }
      return base;
    } catch {
      return base;
    }
  },

  async openInstallOrUpdatePlayStore(): Promise<void> {
    try {
      await Linking.openURL('market://details?id=com.google.android.apps.healthdata');
    } catch {
      await Linking.openURL(
        'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata'
      ).catch(() => {});
    }
  },

  async openSettings(): Promise<void> {
    try {
      nativeHealthConnect?.openHealthConnectSettings?.();
    } catch {
      // ignore if native bridge absent
    }
  },

  /**
   * Requests Sleep, HeartRate, and HRV read permissions, reporting partial vs full grants honestly.
   */
  async requestPermissions(): Promise<HealthConnectPermissionResult> {
    const status = await this.checkAvailability();
    if (!status.available) {
      return {
        grantedAny: false,
        grantedAll: false,
        grantedTypes: [],
        deniedTypes: REQUIRED_HC_PERMISSIONS.map((p) => p.recordType),
        message: status.reason,
      };
    }

    try {
      await nativeHealthConnect.initialize();
      const grantedList: { recordType: string }[] =
        (await nativeHealthConnect.requestPermission([...REQUIRED_HC_PERMISSIONS])) || [];
      const grantedTypes = grantedList.map((g) => g.recordType);
      const deniedTypes = REQUIRED_HC_PERMISSIONS.map((p) => p.recordType).filter(
        (rt) => !grantedTypes.includes(rt)
      );

      if (grantedTypes.length === 0) {
        return {
          grantedAny: false,
          grantedAll: false,
          grantedTypes: [],
          deniedTypes,
          message: 'Health Connect permissions were denied.',
        };
      }

      if (deniedTypes.length > 0) {
        return {
          grantedAny: true,
          grantedAll: false,
          grantedTypes,
          deniedTypes,
          message: `Partial grant (${grantedTypes.join(', ')}). Denied: ${deniedTypes.join(', ')}.`,
        };
      }

      return {
        grantedAny: true,
        grantedAll: true,
        grantedTypes,
        deniedTypes: [],
        message: 'All Health Connect read permissions granted.',
      };
    } catch (err: any) {
      return {
        grantedAny: false,
        grantedAll: false,
        grantedTypes: [],
        deniedTypes: REQUIRED_HC_PERMISSIONS.map((p) => p.recordType),
        message: err?.message || 'Health Connect permission request failed.',
      };
    }
  },

  /**
   * Reads the recent 1 to 7 day window from Health Connect and derives daily metrics cleanly.
   * Never fabricates fake measurements (returns explicit source: 'unavailable' when missing).
   */
  async getDailyBiometrics(targetDate?: string, lookbackDays: number = 7): Promise<DailyBiometrics> {
    const timeZone = getDeviceTimezone();
    const dateStr = targetDate || getLocalDateString(new Date(), timeZone);
    const status = await this.checkAvailability();

    if (!status.available) {
      return makeUnavailableBiometrics(dateStr, status.reason);
    }

    try {
      await nativeHealthConnect.initialize();
      const clampedDays = Math.max(1, Math.min(7, lookbackDays));
      const windowStartDate = shiftDateString(dateStr, -(clampedDays - 1));
      const { startUtcIso } = getLocalDayUtcBounds(windowStartDate, timeZone);
      const { endUtcIso } = getLocalDayUtcBounds(dateStr, timeZone);

      const timeRangeFilter = {
        operator: 'between',
        startTime: startUtcIso,
        endTime: endUtcIso,
      };

      const [sleepRes, hrRes, hrvRes] = await Promise.all([
        nativeHealthConnect.readRecords('SleepSession', { timeRangeFilter }).catch(() => null),
        nativeHealthConnect.readRecords('HeartRate', { timeRangeFilter }).catch(() => null),
        nativeHealthConnect
          .readRecords('HeartRateVariabilityRmssd', { timeRangeFilter })
          .catch(() => null),
      ]);

      return deriveBiometricsFromSamples({
        sleepRecords: sleepRes?.records || [],
        heartRateRecords: hrRes?.records || [],
        hrvRecords: hrvRes?.records || [],
        targetDate: dateStr,
        timeZone,
      });
    } catch {
      return makeUnavailableBiometrics(dateStr, 'Unable to read Health Connect telemetry.');
    }
  },

  /**
   * Syncs biometrics into Zustand store and writes derived daily metrics ONLY to Supabase
   * when authenticated (never uploads raw sensor samples).
   */
  async syncBiometrics(userId?: string): Promise<DailyBiometrics> {
    const biometrics = await this.getDailyBiometrics();
    useEnergyStore.setState({ dailyBiometrics: biometrics });

    if (biometrics.source !== 'measured' && biometrics.source !== 'estimated') {
      return biometrics;
    }

    const realUser = await getAuthenticatedSupabaseUser();
    const targetUserId = userId && userId !== 'guest-user-12345' ? userId : realUser?.id;

    if (realUser && targetUserId) {
      try {
        await supabase.from('biometrics_daily_metrics').upsert(
          {
            user_id: targetUserId,
            date: biometrics.date,
            sleep_hours: biometrics.sleepHours,
            hrv_ms: biometrics.hrvMs,
            resting_hr_bpm: biometrics.restingHrBpm,
            readiness_score: biometrics.readinessScore,
            source: biometrics.source,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,date' }
        );
      } catch {
        // Offline tolerance; local derived metric remains visible
      }
    }

    return biometrics;
  },

  /**
   * Disconnects Health Connect locally and deletes derived biometrics stored for this user in Supabase.
   */
  async disconnectAndDeleteHealthData(): Promise<{ deletedRemote: boolean; message: string }> {
    try {
      const cfg = (await storage.get<Record<string, boolean>>(CONNECTED_SOURCES_KEY)) || {};
      await storage.set(CONNECTED_SOURCES_KEY, { ...cfg, health: false });
    } catch {
      // ignore local flag error
    }

    useEnergyStore.setState({
      dailyBiometrics: makeUnavailableBiometrics(
        undefined,
        'Health Connect disconnected and health data cleared.'
      ),
    });

    const realUser = await getAuthenticatedSupabaseUser();
    let deletedRemote = false;
    if (realUser) {
      try {
        const { error } = await supabase
          .from('biometrics_daily_metrics')
          .delete()
          .eq('user_id', realUser.id);
        deletedRemote = !error;
      } catch {
        deletedRemote = false;
      }
    }

    return {
      deletedRemote,
      message: realUser
        ? deletedRemote
          ? 'Health Connect disconnected and your stored daily biometrics were deleted.'
          : 'Health Connect disconnected locally. Retry online to finish clearing cloud metrics.'
        : 'Health Connect disconnected and local metrics cleared.',
    };
  },
};
