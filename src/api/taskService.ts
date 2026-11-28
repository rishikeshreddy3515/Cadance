import { Task, TaskProject, TaskLabel, PendingTaskMutation } from '../types/task';
import { RoutineModel } from '../types/energy';
import {
  supabase,
  isSupabaseConfigured,
  getAuthenticatedSupabaseUser,
} from './supabaseClient';
import { storage, STORAGE_KEYS } from '../utils/storage';
import { calculateCircadianPhases, isHourInWindow } from '../engine/circadianEngine';
import {
  getDeviceTimezone,
  getLocalDateString,
  shiftDateString,
  timeToDecimalHour,
  utcIsoToLocalParts,
  zonedDateTimeToUtcIso,
} from '../utils/timezone';
import {
  buildTaskDbUpdatePayload,
  isTransientNetworkError,
  nextRetryState,
  normalizeTimestampForDb,
} from '../utils/taskDbMapper';
import { loadUnmigratedGuestTasks } from '../services/guestMigration';

export { buildTaskDbUpdatePayload, isTransientNetworkError, normalizeTimestampForDb };

export const DEFAULT_PROJECTS: TaskProject[] = [
  {
    id: 'proj-work',
    name: 'Work',
    color: '#4A752E',
    icon: 'briefcase',
    isDefault: true,
  },
  {
    id: 'proj-energy',
    name: 'Health & Focus',
    color: '#10B981',
    icon: 'activity',
  },
  {
    id: 'proj-personal',
    name: 'Personal',
    color: '#F59E0B',
    icon: 'user',
  },
];

export const DEFAULT_LABELS: TaskLabel[] = [
  { id: 'label-urgent', name: 'Urgent', color: '#EF4444', priority: 'urgent' },
  { id: 'label-deepwork', name: 'Deep Work', color: '#8B5CF6', priority: 'high' },
  { id: 'label-health', name: 'Health', color: '#10B981', priority: 'medium' },
  { id: 'label-admin', name: 'Admin', color: '#64748B', priority: 'low' },
];

export const generateSeedTasks = (timeZone: string = getDeviceTimezone()): Task[] => {
  const today = getLocalDateString(new Date(), timeZone);
  const yesterday = shiftDateString(today, -1);
  const tomorrow = shiftDateString(today, 1);

  return [
    {
      id: 'task-seed-1',
      title: 'Draft project plan',
      description: 'Focus block during peak morning energy.',
      projectId: 'proj-work',
      labelIds: ['label-deepwork', 'label-urgent'],
      priority: 'urgent',
      requiredEnergy: 'high',
      estimatedDurationMinutes: 60,
      durationMinutes: 60,
      taskCategory: 'deep_work',
      category: 'deep_work',
      isInPeakWindow: true,
      scheduledStartTime: zonedDateTimeToUtcIso(today, '09:00', timeZone),
      scheduledEndTime: zonedDateTimeToUtcIso(today, '10:00', timeZone),
      dueDate: today,
      isCompleted: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'task-seed-2',
      title: 'Study & reading session',
      description: 'Deep reading while focus stays sharp.',
      projectId: 'proj-energy',
      labelIds: ['label-health'],
      priority: 'high',
      requiredEnergy: 'high',
      estimatedDurationMinutes: 45,
      durationMinutes: 45,
      taskCategory: 'learning',
      category: 'learning',
      isInPeakWindow: true,
      scheduledStartTime: zonedDateTimeToUtcIso(today, '10:15', timeZone),
      scheduledEndTime: zonedDateTimeToUtcIso(today, '11:00', timeZone),
      dueDate: today,
      isCompleted: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'task-seed-3',
      title: 'Clear inbox & replies',
      description: 'Quick messages during lower afternoon energy.',
      projectId: 'proj-work',
      labelIds: ['label-urgent'],
      priority: 'high',
      requiredEnergy: 'medium',
      estimatedDurationMinutes: 30,
      durationMinutes: 30,
      taskCategory: 'administration',
      category: 'administration',
      isInPeakWindow: false,
      scheduledStartTime: zonedDateTimeToUtcIso(today, '13:30', timeZone),
      scheduledEndTime: zonedDateTimeToUtcIso(today, '14:00', timeZone),
      dueDate: yesterday,
      isCompleted: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'task-seed-4',
      title: 'Afternoon walk & recharge',
      description: 'Step outside for 15 minutes to reset energy.',
      projectId: 'proj-energy',
      labelIds: ['label-health'],
      priority: 'medium',
      requiredEnergy: 'low',
      estimatedDurationMinutes: 30,
      durationMinutes: 30,
      taskCategory: 'recovery',
      category: 'recovery',
      isInPeakWindow: false,
      scheduledStartTime: zonedDateTimeToUtcIso(today, '14:45', timeZone),
      scheduledEndTime: zonedDateTimeToUtcIso(today, '15:15', timeZone),
      dueDate: today,
      isCompleted: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'task-seed-5',
      title: 'Evening workout',
      description: 'Good energy window for exercise.',
      projectId: 'proj-personal',
      labelIds: ['label-health'],
      priority: 'low',
      requiredEnergy: 'high',
      estimatedDurationMinutes: 45,
      durationMinutes: 45,
      taskCategory: 'exercise',
      category: 'exercise',
      isInPeakWindow: true,
      scheduledStartTime: zonedDateTimeToUtcIso(tomorrow, '17:30', timeZone),
      scheduledEndTime: zonedDateTimeToUtcIso(tomorrow, '18:15', timeZone),
      dueDate: tomorrow,
      isCompleted: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];
};

function mapDbTaskRow(t: any): Task {
  return {
    id: t.id,
    userId: t.user_id,
    user_id: t.user_id,
    title: t.title,
    description: t.description || undefined,
    projectId: t.project_id || 'proj-work',
    labelIds: t.label_ids || [],
    priority: (t.priority?.toLowerCase() || 'medium') as Task['priority'],
    requiredEnergy: t.required_energy || 'medium',
    estimatedDurationMinutes: t.duration_minutes || t.estimated_duration_minutes || 30,
    durationMinutes: t.duration_minutes || t.estimated_duration_minutes || 30,
    duration_minutes: t.duration_minutes || t.estimated_duration_minutes || 30,
    taskCategory: t.task_category || 'deep_work',
    task_category: t.task_category || 'deep_work',
    category: t.task_category || 'deep_work',
    isInPeakWindow: t.is_in_peak_window !== undefined ? Boolean(t.is_in_peak_window) : false,
    is_in_peak_window: t.is_in_peak_window !== undefined ? Boolean(t.is_in_peak_window) : false,
    dueDate: t.due_date || undefined,
    dueAt: t.due_at || undefined,
    actualMinutes: t.actual_minutes || undefined,
    source: t.source || 'manual',
    isCompleted: Boolean(t.is_completed),
    is_completed: Boolean(t.is_completed),
    completedAt: t.completed_at || undefined,
    scheduledEventId: t.scheduled_event_id || undefined,
    calendarEventId: t.calendar_event_id || undefined,
    calendar_event_id: t.calendar_event_id || undefined,
    scheduledStartTime: t.scheduled_start || t.scheduled_start_time || undefined,
    scheduledEndTime: t.scheduled_end || t.scheduled_end_time || undefined,
    scheduled_start: t.scheduled_start || t.scheduled_start_time || undefined,
    scheduled_end: t.scheduled_end || t.scheduled_end_time || undefined,
    createdAt: t.created_at || new Date().toISOString(),
    updatedAt: t.updated_at || new Date().toISOString(),
  };
}

// Re-exported from ../utils/taskDbMapper above

/**
 * Pure helper to determine if a scheduled ISO/time belongs inside the user's peak focus phase.
 */
export async function computePeakFlag(
  startTimestamp?: string | null,
  category?: string,
  routineOverride?: RoutineModel | null,
  timeZone: string = getDeviceTimezone()
): Promise<boolean> {
  if (!startTimestamp) {
    return category === 'deep_work' || category === 'creative_work';
  }
  const routine =
    routineOverride ||
    (await storage.get<RoutineModel>(STORAGE_KEYS.activeRoutineAtom)) ||
    ({ wakeTime: '06:30', sleepTime: '22:30', chronotype: 'MODERATE' } as RoutineModel);

  const phases = calculateCircadianPhases(routine);
  const parts = utcIsoToLocalParts(startTimestamp, timeZone);
  if (!parts) return false;

  const startH = timeToDecimalHour(phases.morningPeakFocus.start);
  const endH = timeToDecimalHour(phases.morningPeakFocus.end);
  return isHourInWindow(parts.decimalHour, startH, endH);
}

/**
 * Task Service: Strictly isolates Guest Mode to local storage (ZERO Supabase writes or unfiltered reads).
 */
export const taskService = {
  /**
   * Fetches tasks for the authenticated user, or purely local tasks when in Guest / offline mode.
   */
  async getTasks(): Promise<Task[]> {
    const persisted = await storage.get<Task[]>(STORAGE_KEYS.tasksAtom);
    const realUser = await getAuthenticatedSupabaseUser();

    // Guest or unauthenticated / unconfigured: local-only storage, NEVER hit Supabase
    if (!realUser) {
      return persisted || [];
    }

    try {
      const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('user_id', realUser.id)
        .order('created_at', { ascending: false });

      if (error || !data) {
        return persisted || [];
      }

      const pendingGuest = await loadUnmigratedGuestTasks(
        realUser.id,
        persisted || [],
        (k) => storage.get(k)
      );
      return [...pendingGuest, ...data.map(mapDbTaskRow)];
    } catch {
      return persisted || [];
    }
  },

  /**
   * Creates a task. Authenticated users persist to Supabase; guests persist locally only.
   */
  async createTask(task: Partial<Task>): Promise<Task> {
    const dur = task.durationMinutes || task.duration_minutes || task.estimatedDurationMinutes || 30;
    const cat = task.taskCategory || task.task_category || task.category || 'deep_work';
    const timeZone = getDeviceTimezone();
    const realUser = await getAuthenticatedSupabaseUser();
    const finalUserId = realUser?.id || 'guest-local';

    const rawStart = task.scheduledStartTime || task.scheduled_start;
    const rawEnd = task.scheduledEndTime || task.scheduled_end;
    const normalizedStart = normalizeTimestampForDb(rawStart, timeZone) || undefined;
    const normalizedEnd = normalizeTimestampForDb(rawEnd, timeZone) || undefined;

    let inPeak = task.isInPeakWindow ?? task.is_in_peak_window;
    if (inPeak === undefined) {
      inPeak = await computePeakFlag(normalizedStart, cat, null, timeZone);
    }

    const nowIso = new Date().toISOString();
    const newTask: Task = {
      id: task.id || `task-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      userId: finalUserId,
      user_id: finalUserId,
      title: task.title || 'Untitled Task',
      description: task.description,
      projectId: task.projectId || task.project_id || 'proj-work',
      labelIds: task.labelIds || task.label_ids || [],
      priority: task.priority || 'medium',
      requiredEnergy: task.requiredEnergy || (cat === 'deep_work' ? 'high' : 'medium'),
      estimatedDurationMinutes: dur,
      durationMinutes: dur,
      duration_minutes: dur,
      taskCategory: cat,
      task_category: cat,
      category: cat,
      isInPeakWindow: Boolean(inPeak),
      is_in_peak_window: Boolean(inPeak),
      dueDate: task.dueDate || task.due_date,
      scheduledStartTime: normalizedStart,
      scheduledEndTime: normalizedEnd,
      scheduled_start: normalizedStart,
      scheduled_end: normalizedEnd,
      source: task.source || 'manual',
      isCompleted: Boolean(task.isCompleted ?? task.is_completed),
      is_completed: Boolean(task.isCompleted ?? task.is_completed),
      completedAt: task.completedAt || task.completed_at,
      repeatRule: task.repeatRule || 'none',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Guest users NEVER write to Supabase or queue remote mutations
    if (!realUser) {
      return newTask;
    }

    try {
      const formattedPriority =
        newTask.priority.charAt(0).toUpperCase() + newTask.priority.slice(1).toLowerCase();

      const { error } = await supabase.from('tasks').insert([
        {
          id: newTask.id,
          user_id: realUser.id,
          title: newTask.title,
          description: newTask.description || null,
          project_id: newTask.projectId,
          label_ids: newTask.labelIds,
          duration_minutes: newTask.durationMinutes,
          estimated_duration_minutes: newTask.estimatedDurationMinutes,
          priority: formattedPriority,
          required_energy: newTask.requiredEnergy,
          task_category: newTask.taskCategory,
          is_in_peak_window: newTask.isInPeakWindow,
          is_completed: newTask.isCompleted,
          completed_at: newTask.completedAt || null,
          due_date: newTask.dueDate || null,
          scheduled_start: newTask.scheduledStartTime || null,
          scheduled_end: newTask.scheduledEndTime || null,
          calendar_event_id: task.calendarEventId || null,
          source: newTask.source || 'manual',
        },
      ]);

      if (error) {
        if (!isTransientNetworkError(error)) {
          throw new Error(error.message || 'Database rejected task creation');
        }
        await this.queueOfflineMutation('create', newTask);
      }
    } catch (e: any) {
      if (!isTransientNetworkError(e)) {
        throw e;
      }
      await this.queueOfflineMutation('create', newTask);
    }

    return newTask;
  },

  /**
   * Updates a task for authenticated users; throws on permanent DB errors so stores roll back cleanly.
   */
  async updateTask(taskId: string, updates: Partial<Task>): Promise<Task> {
    const timeZone = getDeviceTimezone();
    const updatedTask: Partial<Task> = {
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      return { id: taskId, ...updatedTask } as Task;
    }

    const dbPayload = buildTaskDbUpdatePayload(updates, timeZone);
    if (Object.keys(dbPayload).length === 0) {
      return { id: taskId, ...updatedTask } as Task;
    }

    try {
      const { error } = await supabase
        .from('tasks')
        .update(dbPayload)
        .eq('id', taskId)
        .eq('user_id', realUser.id);

      if (error) {
        if (!isTransientNetworkError(error)) {
          throw new Error(error.message || 'Database rejected task update');
        }
        await this.queueOfflineMutation('update', {
          taskId,
          userId: realUser.id,
          updates: dbPayload,
        });
      }
    } catch (err: any) {
      if (!isTransientNetworkError(err)) {
        throw err;
      }
      await this.queueOfflineMutation('update', {
        taskId,
        userId: realUser.id,
        updates: dbPayload,
      });
    }

    return { id: taskId, ...updatedTask } as Task;
  },

  /**
   * Deletes a task cleanly for authenticated users; queues offline only on transient network failures.
   */
  async deleteTask(taskId: string): Promise<boolean> {
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      return true;
    }

    try {
      const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('id', taskId)
        .eq('user_id', realUser.id);

      if (error) {
        if (!isTransientNetworkError(error)) {
          throw new Error(error.message || 'Database rejected task deletion');
        }
        await this.queueOfflineMutation('delete', { taskId, userId: realUser.id });
      }
    } catch (err: any) {
      if (!isTransientNetworkError(err)) {
        throw err;
      }
      await this.queueOfflineMutation('delete', { taskId, userId: realUser.id });
    }

    return true;
  },

  async moveBetweenProjects(taskId: string, targetProjectId: string): Promise<void> {
    await this.updateTask(taskId, { projectId: targetProjectId });
  },

  async getOverdueVisibleTasks(): Promise<Task[]> {
    const tasks = await this.getTasks();
    const today = getLocalDateString(new Date(), getDeviceTimezone());
    return tasks.filter((t) => !t.isCompleted && t.dueDate && t.dueDate < today);
  },

  async getProjects(): Promise<TaskProject[]> {
    const persisted = await storage.get<TaskProject[]>(STORAGE_KEYS.taskProjectsAtom);
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      return persisted && persisted.length > 0 ? persisted : DEFAULT_PROJECTS;
    }

    try {
      const { data, error } = await supabase
        .from('task_projects')
        .select('*')
        .eq('user_id', realUser.id);

      if (error || !data || data.length === 0) {
        return DEFAULT_PROJECTS;
      }
      return data;
    } catch {
      return DEFAULT_PROJECTS;
    }
  },

  async getLabels(): Promise<TaskLabel[]> {
    const persisted = await storage.get<TaskLabel[]>(STORAGE_KEYS.taskLabelsAtom);
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) {
      return persisted && persisted.length > 0 ? persisted : DEFAULT_LABELS;
    }

    try {
      const { data, error } = await supabase
        .from('task_labels')
        .select('*')
        .eq('user_id', realUser.id);

      if (error || !data || data.length === 0) {
        return DEFAULT_LABELS;
      }
      return data;
    } catch {
      return DEFAULT_LABELS;
    }
  },

  async syncTodoist(): Promise<{ syncedCount: number }> {
    return { syncedCount: 0 };
  },

  async syncClickUp(): Promise<{ syncedCount: number }> {
    return { syncedCount: 0 };
  },

  async queueOfflineMutation(type: PendingTaskMutation['type'], payload: any): Promise<void> {
    try {
      const existing =
        (await storage.get<PendingTaskMutation[]>(STORAGE_KEYS.pendingTaskMutations)) || [];
      const mutation: PendingTaskMutation = {
        id: `mutation-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
        type,
        payload,
        timestamp: Date.now(),
        retryCount: 0,
      };
      existing.push(mutation);
      await storage.set(STORAGE_KEYS.pendingTaskMutations, existing);
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[pendingTaskMutations] Failed to queue offline task mutation:', err);
      }
    }
  },

  /**
   * Flushes pending mutations for the active authenticated user ONLY, purging any legacy
   * unauthenticated guest mutations that could otherwise block queue draining.
   */
  async flushPendingMutations(): Promise<number> {
    if (!isSupabaseConfigured()) return 0;
    const realUser = await getAuthenticatedSupabaseUser();
    if (!realUser) return 0;

    try {
      const mutations =
        (await storage.get<PendingTaskMutation[]>(STORAGE_KEYS.pendingTaskMutations)) || [];
      if (mutations.length === 0) return 0;

      let flushedCount = 0;
      const remaining: PendingTaskMutation[] = [];

      for (const mut of mutations) {
        // Discard legacy poisoned guest mutations immediately
        if (
          mut.payload?.userId === 'guest-user-12345' ||
          mut.payload?.user_id === 'guest-user-12345'
        ) {
          continue;
        }

        try {
          if (mut.type === 'create' && mut.payload) {
            const p = mut.payload;
            const prio = p.priority || 'medium';
            const tz = getDeviceTimezone();
            const { error } = await supabase.from('tasks').upsert(
              [
                {
                  id: p.id,
                  user_id: realUser.id,
                  title: p.title,
                  description: p.description || null,
                  project_id: p.projectId || 'proj-work',
                  label_ids: p.labelIds || [],
                  duration_minutes: p.durationMinutes || 30,
                  estimated_duration_minutes: p.estimatedDurationMinutes || p.durationMinutes || 30,
                  priority: prio.charAt(0).toUpperCase() + prio.slice(1).toLowerCase(),
                  required_energy: p.requiredEnergy || 'medium',
                  task_category: p.taskCategory || 'deep_work',
                  is_in_peak_window: Boolean(p.isInPeakWindow),
                  is_completed: Boolean(p.isCompleted),
                  due_date: p.dueDate || null,
                  scheduled_start: normalizeTimestampForDb(p.scheduledStartTime, tz),
                  scheduled_end: normalizeTimestampForDb(p.scheduledEndTime, tz),
                  source: p.source || 'manual',
                },
              ],
              { onConflict: 'id' }
            );
            if (error) throw error;
          } else if (mut.type === 'update' && mut.payload?.taskId) {
            const { error } = await supabase
              .from('tasks')
              .update(mut.payload.updates || {})
              .eq('id', mut.payload.taskId)
              .eq('user_id', realUser.id);
            if (error) throw error;
          } else if (mut.type === 'delete' && mut.payload?.taskId) {
            const { error } = await supabase
              .from('tasks')
              .delete()
              .eq('id', mut.payload.taskId)
              .eq('user_id', realUser.id);
            if (error) throw error;
          }
          flushedCount++;
        } catch (err) {
          const next = nextRetryState(mut, err);
          if (next) remaining.push(next);
        }
      }

      if (remaining.length === 0) {
        await storage.remove(STORAGE_KEYS.pendingTaskMutations);
      } else {
        await storage.set(STORAGE_KEYS.pendingTaskMutations, remaining);
      }
      return flushedCount;
    } catch {
      return 0;
    }
  },
};
