import { getDeviceTimezone, getLocalDateString, utcIsoToLocalParts, zonedDateTimeToUtcIso } from '../utils/timezone.ts';
import type { Task } from '../types/task.ts';
import type { RoutineModel } from '../types/energy.ts';

const GUEST_MIGRATED_KEY_PREFIX = 'cadence_guest_migrated_';
const GUEST_MIGRATED_IDS_PREFIX = 'cadence_guest_migrated_ids_';

export interface GuestMigrationResult {
  migratedTasks: number;
  migratedRoutine: boolean;
  completed: boolean;
  pendingTaskCount: number;
  error?: string;
}

export interface GuestMigrationDeps {
  isConfigured: () => boolean;
  storageGet: <T>(key: string) => Promise<T | null>;
  storageSet: <T>(key: string, val: T) => Promise<void>;
  storageRemove: (key: string) => Promise<void>;
  fetchExistingTasks: (userId: string) => Promise<{ id: string; title: string; scheduled_start: string | null }[]>;
  upsertTaskRow: (row: Record<string, any>) => Promise<{ error: any }>;
  fetchExistingRoutine: (userId: string) => Promise<boolean>;
  upsertRoutineRow: (row: Record<string, any>) => Promise<{ error: any }>;
  updateProfileOnboarding: (userId: string, timeZone: string) => Promise<{ error: any }>;
  tasksStorageKey: string;
  routineStorageKey: string;
  onboardingStorageKey: string;
  timeZone?: string;
}

/**
 * Computes a collision-free deterministic cloud task ID scoped to `userId`.
 * Two accounts created from the same guest session never collide on primary keys,
 * and retrying an interrupted migration always hits the identical target ID.
 */
export function buildUserScopedMigrationTaskId(userId: string, originalTaskId: string): string {
  const prefix = `m_${userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}_`;
  if (originalTaskId.startsWith(prefix)) {
    return originalTaskId;
  }
  return `${prefix}${originalTaskId}`;
}

export function selectUnmigratedGuestTasks(tasks: Task[], migratedIds: Set<string>): Task[] {
  return tasks.filter(
    (t) =>
      (!t.userId || t.userId === 'guest-user-12345' || t.userId === 'guest-local' || t.user_id === 'guest-user-12345') &&
      !migratedIds.has(t.id)
  );
}

/**
 * Guest tasks not yet copied to `userId`'s account, so a remote refresh can keep them
 * instead of overwriting local storage with server rows only.
 */
export async function loadUnmigratedGuestTasks(
  userId: string,
  localTasks: Task[],
  storageGet: GuestMigrationDeps['storageGet']
): Promise<Task[]> {
  if (await storageGet<boolean>(`${GUEST_MIGRATED_KEY_PREFIX}${userId}`)) return [];
  const migratedIds = new Set<string>((await storageGet<string[]>(`${GUEST_MIGRATED_IDS_PREFIX}${userId}`)) || []);
  return selectUnmigratedGuestTasks(localTasks, migratedIds);
}

/**
 * Pure, dependency-injected migration coordinator:
 * - Zero remote calls for guest/unconfigured sessions
 * - Collision-free per-user task IDs + remote deduplication
 * - Preserves local unmigrated tasks and retries gracefully on partial failure
 */
export async function runGuestMigrationWithDeps(
  userId: string,
  deps: GuestMigrationDeps
): Promise<GuestMigrationResult> {
  if (!userId || userId === 'guest-user-12345' || userId.startsWith('guest') || !deps.isConfigured()) {
    return { migratedTasks: 0, migratedRoutine: false, completed: false, pendingTaskCount: 0 };
  }

  const migratedFlagKey = `${GUEST_MIGRATED_KEY_PREFIX}${userId}`;
  const migratedIdsKey = `${GUEST_MIGRATED_IDS_PREFIX}${userId}`;
  const alreadyMigrated = await deps.storageGet<boolean>(migratedFlagKey);
  if (alreadyMigrated) {
    return { migratedTasks: 0, migratedRoutine: false, completed: true, pendingTaskCount: 0 };
  }

  const timeZone = deps.timeZone || getDeviceTimezone();
  const today = getLocalDateString(new Date(), timeZone);
  let migratedTasks = 0;
  let migratedRoutine = false;
  let hasFailures = false;
  let lastErrorMsg: string | undefined;

  try {
    const localTasks = (await deps.storageGet<Task[]>(deps.tasksStorageKey)) || [];
    const previouslyMigratedIds = new Set<string>(
      (await deps.storageGet<string[]>(migratedIdsKey)) || []
    );

    const guestOnlyTasks = selectUnmigratedGuestTasks(localTasks, previouslyMigratedIds);

    const updatedLocalTasks = [...localTasks];
    let pendingTaskCount = guestOnlyTasks.length;

    if (guestOnlyTasks.length > 0) {
      let existingRemote: { id: string; title: string; scheduled_start: string | null }[] = [];
      try {
        existingRemote = await deps.fetchExistingTasks(userId);
      } catch {
        // Proceed with upsert using deterministic scoped IDs
      }

      const existingRemoteIds = new Set(existingRemote.map((r) => r.id));
      const existingSignatureSet = new Set(
        existingRemote.map((r) => `${(r.title || '').trim().toLowerCase()}::${r.scheduled_start || ''}`)
      );

      for (const t of guestOnlyTasks) {
        const startParts = t.scheduledStartTime ? utcIsoToLocalParts(t.scheduledStartTime, timeZone) : null;
        const endParts = t.scheduledEndTime ? utcIsoToLocalParts(t.scheduledEndTime, timeZone) : null;

        const scheduledStartIso = startParts
          ? zonedDateTimeToUtcIso(startParts.dateStr || today, startParts.hhmm, timeZone)
          : null;
        const scheduledEndIso = endParts
          ? zonedDateTimeToUtcIso(endParts.dateStr || today, endParts.hhmm, timeZone)
          : null;

        const cloudId = buildUserScopedMigrationTaskId(userId, t.id);
        const sig = `${(t.title || '').trim().toLowerCase()}::${scheduledStartIso || ''}`;

        if (existingRemoteIds.has(cloudId) || existingSignatureSet.has(sig)) {
          previouslyMigratedIds.add(t.id);
          pendingTaskCount--;
          continue;
        }

        const prio = t.priority || 'medium';
        const row = {
          id: cloudId,
          user_id: userId,
          title: t.title,
          description: t.description || null,
          project_id: t.projectId || 'proj-work',
          label_ids: t.labelIds || [],
          priority: prio.charAt(0).toUpperCase() + prio.slice(1).toLowerCase(),
          required_energy: t.requiredEnergy || 'medium',
          duration_minutes: t.durationMinutes || t.estimatedDurationMinutes || 30,
          estimated_duration_minutes: t.estimatedDurationMinutes || t.durationMinutes || 30,
          task_category: t.taskCategory || t.category || 'deep_work',
          is_in_peak_window: Boolean(t.isInPeakWindow),
          is_completed: Boolean(t.isCompleted),
          due_date: t.dueDate || null,
          completed_at: t.completedAt || null,
          scheduled_start: scheduledStartIso,
          scheduled_end: scheduledEndIso,
          source: t.source || 'manual',
        };

        const { error } = await deps.upsertTaskRow(row);
        if (error) {
          hasFailures = true;
          lastErrorMsg = error?.message || 'Task migration failed';
          break; // Stop cleanly; already-migrated IDs are persisted so retry skips them safely
        }

        previouslyMigratedIds.add(t.id);
        existingSignatureSet.add(sig);
        migratedTasks++;
        pendingTaskCount--;

        const idx = updatedLocalTasks.findIndex((item) => item.id === t.id);
        if (idx !== -1) {
          updatedLocalTasks[idx] = {
            ...updatedLocalTasks[idx],
            id: cloudId,
            userId,
            user_id: userId,
            scheduledStartTime: scheduledStartIso || updatedLocalTasks[idx].scheduledStartTime,
            scheduledEndTime: scheduledEndIso || updatedLocalTasks[idx].scheduledEndTime,
          };
        }
      }

      await deps.storageSet(migratedIdsKey, Array.from(previouslyMigratedIds));
      await deps.storageSet(deps.tasksStorageKey, updatedLocalTasks);
    }

    // 2. Migrate custom routine if remote account has none yet
    if (!hasFailures) {
      const localRoutine = await deps.storageGet<RoutineModel>(deps.routineStorageKey);
      if (localRoutine && !localRoutine.isDefault) {
        const hasRemoteRoutine = await deps.fetchExistingRoutine(userId);
        if (!hasRemoteRoutine) {
          const { error: rErr } = await deps.upsertRoutineRow({
            user_id: userId,
            name: localRoutine.name || 'Personalized Circadian Routine',
            chronotype: localRoutine.chronotype || 'MODERATE',
            wake_time: localRoutine.wakeTime || '06:30',
            sleep_time: localRoutine.sleepTime || '22:30',
            wind_down_time: localRoutine.windDownTime || '21:30',
            peak_start: localRoutine.peakStart || '08:30',
            peak_end: localRoutine.peakEnd || '11:00',
            slump_start: localRoutine.slumpStart || '13:00',
            slump_end: localRoutine.slumpEnd || '15:30',
            caffeine_cutoff: localRoutine.caffeineCutoff || '14:00',
            second_wind_start: localRoutine.secondWindStart || '16:30',
            second_wind_end: localRoutine.secondWindEnd || '18:00',
            target_sleep_hours: localRoutine.targetSleepHours || 8,
            selected_boosters: localRoutine.selected_boosters || ['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'],
            is_default: false,
            updated_at: localRoutine.updatedAt || new Date().toISOString(),
          });
          if (rErr) {
            hasFailures = true;
            lastErrorMsg = rErr?.message || 'Routine migration failed';
          } else {
            migratedRoutine = true;
          }
        }
      }
    }

    // 3. Migrate onboarding completion flag ONLY when tasks/routine finished cleanly
    if (!hasFailures) {
      const localCompleted = await deps.storageGet<boolean>(deps.onboardingStorageKey);
      if (localCompleted) {
        const { error: pErr } = await deps.updateProfileOnboarding(userId, timeZone);
        if (pErr) {
          hasFailures = true;
          lastErrorMsg = pErr?.message || 'Profile onboarding update failed';
        }
      }
    }

    if (!hasFailures) {
      await deps.storageSet(migratedFlagKey, true);
      await deps.storageRemove('isGuest');
      return { migratedTasks, migratedRoutine, completed: true, pendingTaskCount: 0 };
    }

    return {
      migratedTasks,
      migratedRoutine,
      completed: false,
      pendingTaskCount,
      error: lastErrorMsg,
    };
  } catch (err: any) {
    return {
      migratedTasks,
      migratedRoutine,
      completed: false,
      pendingTaskCount: 1,
      error: err?.message || 'Migration interrupted',
    };
  }
}

/**
 * Production runtime wrapper delegating to live Supabase + encrypted app storage.
 */
export async function migrateGuestDataToAccount(userId: string): Promise<GuestMigrationResult> {
  const [{ supabase, isSupabaseConfigured }, { storage, STORAGE_KEYS }] = await Promise.all([
    import('../api/supabaseClient'),
    import('../utils/storage'),
  ]);

  return runGuestMigrationWithDeps(userId, {
    isConfigured: isSupabaseConfigured,
    storageGet: (k) => storage.get(k),
    storageSet: (k, v) => storage.set(k, v),
    storageRemove: (k) => storage.remove(k),
    fetchExistingTasks: async (uid) => {
      const { data } = await supabase
        .from('tasks')
        .select('id, title, scheduled_start')
        .eq('user_id', uid);
      return data || [];
    },
    upsertTaskRow: async (row) => {
      const { error } = await supabase.from('tasks').upsert([row], { onConflict: 'id' });
      return { error };
    },
    fetchExistingRoutine: async (uid) => {
      const { data } = await supabase.from('routines').select('id').eq('user_id', uid).maybeSingle();
      return Boolean(data);
    },
    upsertRoutineRow: async (row) => {
      const { error } = await supabase.from('routines').upsert(row, { onConflict: 'user_id' });
      return { error };
    },
    updateProfileOnboarding: async (uid, tz) => {
      const { error } = await supabase
        .from('profiles')
        .update({
          has_completed_onboarding: true,
          timezone: tz,
          updated_at: new Date().toISOString(),
        })
        .eq('id', uid);
      return { error };
    },
    tasksStorageKey: STORAGE_KEYS.tasksAtom,
    routineStorageKey: STORAGE_KEYS.activeRoutineAtom,
    onboardingStorageKey: STORAGE_KEYS.hasCompletedOnboarding,
    timeZone: getDeviceTimezone(),
  });
}
