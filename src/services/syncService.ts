import { storage } from '../utils/storage';
import { healthConnectService, isHealthConnectAvailable, getHealthConnectStatus } from './healthConnect';
import {
  deviceCalendarService,
  type DeviceCalendarSyncStatus,
} from './deviceCalendar';
import { useAuthStore } from '../store/useAuthStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { DailyBiometrics } from '../types/energy';

export const CONNECTED_SOURCES_KEY = 'cadence_connected_sources';

export interface ConnectedSourcesConfig {
  health: boolean;
  gcal: boolean;
  todoist: boolean;
  glucose: boolean;
}

export const DEFAULT_CONNECTED_SOURCES: ConnectedSourcesConfig = {
  health: false,
  gcal: false,
  todoist: false,
  glucose: false,
};

export interface IntegrationStatusSummary {
  health: {
    enabled: boolean;
    available: boolean;
    reason: string;
  };
  gcal: {
    enabled: boolean;
    status: DeviceCalendarSyncStatus;
    calendarTitle?: string;
    error?: string;
  };
}

export const syncService = {
  async getConnectedSources(): Promise<ConnectedSourcesConfig> {
    try {
      const saved = await storage.get<ConnectedSourcesConfig>(CONNECTED_SOURCES_KEY);
      if (saved) return { ...DEFAULT_CONNECTED_SOURCES, ...saved };
    } catch (e) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[SyncService] Failed reading connected sources:', e);
      }
    }
    return DEFAULT_CONNECTED_SOURCES;
  },

  async setConnectedSources(config: ConnectedSourcesConfig): Promise<void> {
    try {
      await storage.set(CONNECTED_SOURCES_KEY, config);
    } catch (e) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[SyncService] Failed saving connected sources:', e);
      }
    }
  },

  async getIntegrationStatus(): Promise<IntegrationStatusSummary> {
    const [config, hcStatus, calPerm] = await Promise.all([
      this.getConnectedSources(),
      Promise.resolve(getHealthConnectStatus()),
      deviceCalendarService.getPermissionState(),
    ]);

    let calStatus: DeviceCalendarSyncStatus = 'disconnected';
    let calendarTitle: string | undefined;
    let errorMsg: string | undefined = calPerm.granted ? undefined : calPerm.message;

    if (calPerm.status === 'unavailable') {
      calStatus = 'unavailable';
    } else if (calPerm.status === 'blocked') {
      calStatus = 'blocked';
    } else if (calPerm.status === 'denied') {
      calStatus = 'denied';
    } else if (calPerm.granted) {
      const { preferred } = await deviceCalendarService.listDeviceCalendars();
      if (!preferred) {
        calStatus = 'no_calendar';
        errorMsg = 'No writable calendar found on device.';
      } else {
        calStatus = 'connected';
        calendarTitle = preferred.title;
      }
    }

    return {
      health: {
        enabled: config.health,
        available: hcStatus.available,
        reason: hcStatus.reason,
      },
      gcal: {
        enabled: config.gcal,
        status: calStatus,
        calendarTitle,
        error: errorMsg,
      },
    };
  },

  /**
   * Executes synchronization across enabled & supported device sources without fabricating results.
   */
  async syncAll(): Promise<{
    biometrics?: DailyBiometrics;
    eventsCount: number;
    syncedTodosCount: number;
    healthStatus: string;
    gcalStatus: DeviceCalendarSyncStatus;
    gcalError?: string;
  }> {
    const config = await this.getConnectedSources();
    const authState = useAuthStore.getState();
    const isGuest = authState.profile?.isGuest ?? true;
    const userId = isGuest ? undefined : authState.user?.id;

    let biometrics: DailyBiometrics | undefined;
    let healthStatus = isHealthConnectAvailable()
      ? 'Ready'
      : getHealthConnectStatus().reason;

    if (config.health) {
      try {
        biometrics = await healthConnectService.syncBiometrics(userId);
        healthStatus = biometrics.statusReason || healthStatus;
      } catch (err: any) {
        healthStatus = err?.message || 'Health Connect sync failed';
      }
    }

    let eventsCount = 0;
    let gcalStatus: DeviceCalendarSyncStatus = 'disconnected';
    let gcalError: string | undefined;

    if (config.gcal) {
      const calRes = await deviceCalendarService.syncVisibleWindow({ userId });
      if (calRes.events.length > 0) {
        const calendarStore = useCalendarStore.getState();
        for (const ev of calRes.events) {
          calendarStore.addEvent(ev);
        }
      }
      eventsCount = calRes.events.length;
      gcalStatus = calRes.status;
      gcalError = calRes.error;
    }

    return {
      biometrics,
      eventsCount,
      syncedTodosCount: 0,
      healthStatus,
      gcalStatus,
      gcalError,
    };
  },
};
