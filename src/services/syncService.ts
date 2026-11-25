import { storage } from '../utils/storage';
import { healthConnectService, isHealthConnectAvailable, getHealthConnectStatus } from './healthConnect';
import { googleCalendarService, type GoogleCalendarSyncStatus } from './googleCalendar';
import { useAuthStore } from '../store/useAuthStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { DailyBiometrics } from '../types/energy';
import { getGoogleProviderTokens } from '../api/supabaseClient';

export const CONNECTED_SOURCES_KEY = 'cadence_connected_sources';

export interface ConnectedSourcesConfig {
  health: boolean;
  gcal: boolean;
  todoist: boolean;
  glucose: boolean;
}

/**
 * Defaults honestly to false until the user connects or toggles an available source.
 */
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
    status: GoogleCalendarSyncStatus;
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
    const [config, hcStatus, gcalTokens] = await Promise.all([
      this.getConnectedSources(),
      Promise.resolve(getHealthConnectStatus()),
      getGoogleProviderTokens(),
    ]);

    const authState = useAuthStore.getState();
    const isGuest = authState.profile?.isGuest ?? true;
    const hasProviderToken = Boolean(
      (authState.session as any)?.provider_token || gcalTokens.providerToken || gcalTokens.providerRefreshToken
    );

    return {
      health: {
        enabled: config.health,
        available: hcStatus.available,
        reason: hcStatus.reason,
      },
      gcal: {
        enabled: config.gcal,
        status: isGuest || !hasProviderToken ? 'disconnected' : 'connected',
      },
    };
  },

  /**
   * Executes synchronization across enabled & supported integrations without fabricating failures as successes.
   */
  async syncAll(): Promise<{
    biometrics?: DailyBiometrics;
    eventsCount: number;
    syncedTodosCount: number;
    healthStatus: string;
    gcalStatus: GoogleCalendarSyncStatus;
    gcalError?: string;
  }> {
    const config = await this.getConnectedSources();
    const authState = useAuthStore.getState();
    const isGuest = authState.profile?.isGuest ?? true;
    const userId = isGuest ? undefined : authState.user?.id;
    const providerToken = (authState.session as any)?.provider_token;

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
    let gcalStatus: GoogleCalendarSyncStatus = 'disconnected';
    let gcalError: string | undefined;

    if (config.gcal) {
      const gcalRes = await googleCalendarService.syncCalendarEvents(providerToken, userId);
      if (gcalRes.events.length > 0) {
        const calendarStore = useCalendarStore.getState();
        for (const ev of gcalRes.events) {
          calendarStore.addEvent(ev);
        }
      }
      eventsCount = gcalRes.events.length;
      gcalStatus = gcalRes.status;
      gcalError = gcalRes.error;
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
