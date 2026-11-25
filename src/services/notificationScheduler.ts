import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { NOTIFICATION_CHANNELS, NOTIFICATION_COPY } from '../constants/notificationCopy';
import type { PlannedNotification } from '../utils/notificationPlan';

export type NotificationPermissionState = 'granted' | 'denied' | 'blocked';

const MANAGED_PLAN_PREFIX = 'cadence-plan:';
const FOCUS_ONGOING_ID = 'cadence-focus-ongoing';
const FOCUS_COMPLETE_ID = 'cadence-focus-complete';
const IMPORTANCE_DEFAULT = 5 as Notifications.AndroidImportance;
const IMPORTANCE_HIGH = 6 as Notifications.AndroidImportance;

let handlerInitialized = false;
let syncQueue: Promise<void> = Promise.resolve();

export function initializeNotifications(): void {
  if (handlerInitialized) return;
  handlerInitialized = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await Promise.all([
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.taskStart.id, {
      name: NOTIFICATION_CHANNELS.taskStart.name,
      description: NOTIFICATION_CHANNELS.taskStart.description,
      importance: IMPORTANCE_HIGH,
      vibrationPattern: [0, 200, 150, 200],
      enableVibrate: true,
    }),
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.energyPeak.id, {
      name: NOTIFICATION_CHANNELS.energyPeak.name,
      description: NOTIFICATION_CHANNELS.energyPeak.description,
      importance: IMPORTANCE_DEFAULT,
      enableVibrate: true,
    }),
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.dailyPlan.id, {
      name: NOTIFICATION_CHANNELS.dailyPlan.name,
      description: NOTIFICATION_CHANNELS.dailyPlan.description,
      importance: IMPORTANCE_DEFAULT,
    }),
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.overdue.id, {
      name: NOTIFICATION_CHANNELS.overdue.name,
      description: NOTIFICATION_CHANNELS.overdue.description,
      importance: IMPORTANCE_HIGH,
      vibrationPattern: [0, 250, 150, 250],
      enableVibrate: true,
    }),
    Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.focusSession.id, {
      name: NOTIFICATION_CHANNELS.focusSession.name,
      description: NOTIFICATION_CHANNELS.focusSession.description,
      importance: IMPORTANCE_HIGH,
    }),
  ]);
}

export async function checkNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  try {
    const perms = await Notifications.getPermissionsAsync();
    if (perms.granted) return 'granted';
    return perms.canAskAgain === false ? 'blocked' : 'denied';
  } catch {
    return 'denied';
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  try {
    await ensureAndroidChannels();
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return 'granted';
    if (existing.canAskAgain === false) return 'blocked';

    const requested = await Notifications.requestPermissionsAsync();
    if (requested.granted) return 'granted';
    return requested.canAskAgain === false ? 'blocked' : 'denied';
  } catch {
    return 'denied';
  }
}

async function cancelManagedPlanNotifications(): Promise<void> {
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  const managedIds = existing
    .filter(
      (req) =>
        req.identifier.startsWith(MANAGED_PLAN_PREFIX) ||
        req.content.data?.managedBy === 'cadence-plan'
    )
    .map((req) => req.identifier);

  await Promise.all(
    managedIds.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {}))
  );
}

export const notificationScheduler = {
  openAppSettings: () => Linking.openSettings().catch(() => {}),

  async reconcilePlan(plan: PlannedNotification[]): Promise<number> {
    let scheduled = 0;

    syncQueue = syncQueue
      .catch(() => {})
      .then(async () => {
        initializeNotifications();
        const perm = await checkNotificationPermissionStatus();
        if (perm !== 'granted') {
          await cancelManagedPlanNotifications();
          scheduled = 0;
          return;
        }

        await ensureAndroidChannels();
        await cancelManagedPlanNotifications();

        const nowMs = Date.now();
        for (const item of plan) {
          if (item.fireAtMs <= nowMs + 5_000) continue;
          await Notifications.scheduleNotificationAsync({
            identifier: `${MANAGED_PLAN_PREFIX}${item.key}`,
            content: {
              title: item.title,
              body: item.body,
              sound: 'default',
              data: {
                ...item.data,
                managedBy: 'cadence-plan',
              },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: new Date(item.fireAtMs),
              channelId: item.channelId,
            },
          });
          scheduled++;
        }
      });

    await syncQueue;
    return scheduled;
  },

  async cancelAllManagedPlanNotifications(): Promise<void> {
    syncQueue = syncQueue
      .catch(() => {})
      .then(async () => {
        await cancelManagedPlanNotifications();
      });
    await syncQueue;
  },

  async sendTestNotification(): Promise<{ ok: boolean; error?: string }> {
    try {
      initializeNotifications();
      const perm = await requestNotificationPermission();
      if (perm !== 'granted') {
        return {
          ok: false,
          error:
            perm === 'blocked'
              ? 'Notifications are blocked in Android Settings.'
              : 'Notification permission was denied.',
        };
      }
      await ensureAndroidChannels();
      await Notifications.scheduleNotificationAsync({
        identifier: `cadence-test-${Date.now()}`,
        content: {
          title: 'Cadence Notifications Ready',
          body: 'Local task start, energy peak, and overdue reminders are working.',
          sound: 'default',
          data: { type: 'test', screen: 'Today' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 2,
          channelId: NOTIFICATION_CHANNELS.taskStart.id,
        },
      });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not schedule test notification.' };
    }
  },

  async presentOngoingFocusNotification(taskTitle: string): Promise<void> {
    try {
      const perm = await checkNotificationPermissionStatus();
      if (perm !== 'granted') return;
      initializeNotifications();
      await ensureAndroidChannels();

      const copy = NOTIFICATION_COPY.focusOngoing(taskTitle);
      await Notifications.scheduleNotificationAsync({
        identifier: FOCUS_ONGOING_ID,
        content: {
          title: copy.title,
          body: copy.body,
          sticky: true,
          autoDismiss: false,
          sound: false,
          data: { type: 'focus-ongoing', screen: 'Today' },
        },
        trigger: Platform.OS === 'android' ? { channelId: NOTIFICATION_CHANNELS.focusSession.id } : null,
      });
    } catch {
      // Non-fatal on simulators or restricted OEM builds
    }
  },

  async dismissOngoingFocusNotification(): Promise<void> {
    await Promise.all([
      Notifications.dismissNotificationAsync(FOCUS_ONGOING_ID).catch(() => {}),
      Notifications.cancelScheduledNotificationAsync(FOCUS_ONGOING_ID).catch(() => {}),
    ]);
  },

  async scheduleFocusCompletionNotification(
    taskId: string,
    taskTitle: string,
    endAtMs: number,
    plannedMinutes: number
  ): Promise<void> {
    try {
      const perm = await checkNotificationPermissionStatus();
      if (perm !== 'granted') return;
      if (endAtMs <= Date.now() + 2_000) return;

      initializeNotifications();
      await ensureAndroidChannels();

      await Notifications.cancelScheduledNotificationAsync(FOCUS_COMPLETE_ID).catch(() => {});
      const copy = NOTIFICATION_COPY.focusComplete(taskTitle, plannedMinutes);
      await Notifications.scheduleNotificationAsync({
        identifier: FOCUS_COMPLETE_ID,
        content: {
          title: copy.title,
          body: copy.body,
          sound: 'default',
          data: { type: 'focus-complete', taskId, screen: 'Today' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(endAtMs),
          channelId: NOTIFICATION_CHANNELS.focusSession.id,
        },
      });
    } catch {
      // Non-fatal
    }
  },

  async cancelFocusCompletionNotification(): Promise<void> {
    await Notifications.cancelScheduledNotificationAsync(FOCUS_COMPLETE_ID).catch(() => {});
  },
};
