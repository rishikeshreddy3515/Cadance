import { create } from 'zustand';
import { Task, TaskProject, TaskLabel, TaskPriorityBuckets } from '../types/task';
import {
  taskService,
  DEFAULT_PROJECTS,
  DEFAULT_LABELS,
} from '../api/taskService';
import { STORAGE_KEYS, persistAtomEffect } from '../utils/storage';
import { useCalendarStore } from './useCalendarStore';
import { useEnergyStore } from './useEnergyStore';
import { CalendarEvent } from '../types/calendar';
import {
  calculateCircadianPhases,
  findBestSlot,
  isHourInWindow,
} from '../engine/circadianEngine';
import {
  addMinutesToTime,
  getDeviceTimezone,
  getLocalDateString,
  getLocalTimeParts,
  timeToDecimalHour,
  utcIsoToLocalParts,
  zonedDateTimeToUtcIso,
} from '../utils/timezone';
import { calendarService } from '../api/calendarService';
import {
  buildDuplicatedTaskInput,
  buildTaskEditPatch,
  TaskEditFormInput,
} from '../utils/taskEditing';
import {
  applyUndoToTaskList,
  createUndoTaskAction,
  type UndoTaskAction,
} from '../utils/taskUndo';
import { useTimetableStore } from './useTimetableStore';
import { useAdaptiveEnergyStore } from './useAdaptiveEnergyStore';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';

export interface TaskLifecycleHooks {
  onTaskSaved?: (task: Task) => void | Promise<void>;
  onTaskDeleted?: (task: Task) => void | Promise<void>;
}

const lifecycleHooks: TaskLifecycleHooks = {};

export function registerTaskLifecycleHooks(hooks: TaskLifecycleHooks): void {
  if (hooks.onTaskSaved) lifecycleHooks.onTaskSaved = hooks.onTaskSaved;
  if (hooks.onTaskDeleted) lifecycleHooks.onTaskDeleted = hooks.onTaskDeleted;
}

let undoDeleteTimer: ReturnType<typeof setTimeout> | null = null;
function clearUndoDeleteTimer() {
  if (undoDeleteTimer) {
    clearTimeout(undoDeleteTimer);
    undoDeleteTimer = null;
  }
}

export interface RecentlyDeletedTask {
  task: Task;
  calendarEvent?: CalendarEvent;
  expiresAt: number;
}

export interface TaskState {
  isSyncingTodosAtom: boolean;
  hasFirstTodoSyncFinishedAtom: boolean;
  processedIdsAtom: string[];

  tasks: Task[];
  projects: TaskProject[];
  labels: TaskLabel[];
  selectedProjectId: string;
  isLoading: boolean;
  isHydrated: boolean;
  lastError: string | null;
  recentlyDeletedTask: RecentlyDeletedTask | null;
  pendingUndo: UndoTaskAction | null;
  editingTaskRequest: Task | null;

  hydrate: () => Promise<void>;
  fetchTasks: () => Promise<Task[]>;
  setSelectedProjectId: (projectId: string) => void;
  requestEditTask: (task: Task | null) => void;
  createTask: (task: Partial<Task>) => Promise<Task>;
  updateTask: (taskId: string, updates: Partial<Task>) => Promise<Task>;
  editTask: (taskId: string, input: TaskEditFormInput) => Promise<Task>;
  duplicateTask: (taskId: string) => Promise<Task | null>;
  deleteTask: (taskId: string) => Promise<void>;
  undoDeleteTask: () => Promise<void>;
  dismissUndoDelete: () => void;
  performUndo: () => Promise<void>;
  dismissUndo: () => void;
  recordMoveUndo: (
    previousTasks: Task[],
    previousCalendarEvents?: CalendarEvent[],
    message?: string
  ) => void;
  toggleTaskCompletion: (taskId: string) => Promise<void>;
  moveTaskBetweenProjects: (taskId: string, targetProjectId: string) => Promise<void>;
  scheduleTaskToTimeline: (
    taskId: string,
    targetDateOrIso?: string,
    explicitTimeHHMM?: string,
    skipMoveUndo?: boolean
  ) => Promise<void>;
  syncExternalTodos: () => Promise<void>;

  taskPrioritySelector: (projectIdFilter?: string) => TaskPriorityBuckets;
  overdueTasksCountSelector: () => number;
}

const hasFirstTodoSyncPersistence = persistAtomEffect<boolean>(
  STORAGE_KEYS.hasFirstTodoSyncFinishedAtom,
  { defaultValue: false }
);

const processedIdsPersistence = persistAtomEffect<string[]>(
  STORAGE_KEYS.processedIdsAtom,
  { defaultValue: [] }
);

const tasksPersistence = persistAtomEffect<Task[]>(
  STORAGE_KEYS.tasksAtom,
  { defaultValue: [] }
);

const projectsPersistence = persistAtomEffect<TaskProject[]>(
  STORAGE_KEYS.taskProjectsAtom,
  { defaultValue: DEFAULT_PROJECTS }
);

const labelsPersistence = persistAtomEffect<TaskLabel[]>(
  STORAGE_KEYS.taskLabelsAtom,
  { defaultValue: DEFAULT_LABELS }
);

export const useTaskStore = create<TaskState>((set, get) => ({
  isSyncingTodosAtom: false,
  hasFirstTodoSyncFinishedAtom: false,
  processedIdsAtom: [],

  tasks: [],
  projects: DEFAULT_PROJECTS,
  labels: DEFAULT_LABELS,
  selectedProjectId: 'all',
  isLoading: false,
  isHydrated: false,
  lastError: null,
  recentlyDeletedTask: null,
  pendingUndo: null,
  editingTaskRequest: null,

  hydrate: async () => {
    try {
      const [
        savedHasFirstSync,
        savedProcessedIds,
        savedTasks,
        savedProjects,
        savedLabels,
      ] = await Promise.all([
        hasFirstTodoSyncPersistence.load(),
        processedIdsPersistence.load(),
        tasksPersistence.load(),
        projectsPersistence.load(),
        labelsPersistence.load(),
      ]);

      const initialTasks = savedTasks || [];
      const initialProjects =
        savedProjects && savedProjects.length > 0 ? savedProjects : DEFAULT_PROJECTS;
      const initialLabels =
        savedLabels && savedLabels.length > 0 ? savedLabels : DEFAULT_LABELS;

      set({
        hasFirstTodoSyncFinishedAtom: savedHasFirstSync ?? false,
        processedIdsAtom: savedProcessedIds || [],
        tasks: initialTasks,
        projects: initialProjects,
        labels: initialLabels,
        isHydrated: true,
      });

      await taskService.flushPendingMutations();
      const remoteTasks = await taskService.getTasks();
      set({ tasks: remoteTasks || [] });
      await tasksPersistence.save(remoteTasks || []);
    } catch (err: any) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[useTaskStore] Hydration error:', err);
      }
      set({ isHydrated: true, lastError: err?.message || null });
    }
  },

  fetchTasks: async (): Promise<Task[]> => {
    set({ isLoading: true, lastError: null });
    try {
      await taskService.flushPendingMutations();
      const fetched = await taskService.getTasks();
      set({ tasks: fetched || [], isLoading: false });
      await tasksPersistence.save(fetched || []);
      return fetched || [];
    } catch (err: any) {
      set({ isLoading: false, lastError: err?.message || 'Failed to load tasks' });
      return get().tasks;
    }
  },

  setSelectedProjectId: (projectId: string) => {
    set({ selectedProjectId: projectId });
  },

  requestEditTask: (task: Task | null) => {
    set({ editingTaskRequest: task });
  },

  createTask: async (taskInput: Partial<Task>): Promise<Task> => {
    try {
      const newTask = await taskService.createTask(taskInput);
      const updated = [newTask, ...get().tasks];
      set({ tasks: updated, lastError: null });
      await tasksPersistence.save(updated);
      void lifecycleHooks.onTaskSaved?.(newTask);
      return newTask;
    } catch (err: any) {
      set({ lastError: err?.message || 'Failed to create task' });
      throw err;
    }
  },

  updateTask: async (taskId: string, updates: Partial<Task>): Promise<Task> => {
    const currentTasks = get().tasks;
    const target = currentTasks.find((t) => t.id === taskId);
    const optimistic: Task = {
      ...(target || ({ id: taskId } as Task)),
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    const updatedTasks = currentTasks.map((t) => (t.id === taskId ? optimistic : t));
    set({ tasks: updatedTasks });
    await tasksPersistence.save(updatedTasks);

    try {
      await taskService.updateTask(taskId, updates);
    } catch (err: any) {
      set({ tasks: currentTasks, lastError: err?.message || 'Failed to update task' });
      await tasksPersistence.save(currentTasks);
      throw err;
    }

    void useAdaptiveEnergyStore.getState().recordTaskChange(target, optimistic);
    void lifecycleHooks.onTaskSaved?.(optimistic);
    return optimistic;
  },

  editTask: async (taskId: string, input: TaskEditFormInput): Promise<Task> => {
    const prevTasks = get().tasks;
    const existing = prevTasks.find((t) => t.id === taskId);
    if (!existing) {
      throw new Error('Task not found.');
    }

    const timeZone = getDeviceTimezone();
    const routine = useEnergyStore.getState().activeRoutineAtom;
    const { updates, startUtcIso, endUtcIso } = buildTaskEditPatch(
      existing,
      input,
      routine,
      timeZone
    );

    const calendarStore = useCalendarStore.getState();
    const calEventId = existing.scheduledEventId || `event-task-${existing.id}`;
    const prevCalEvent = calendarStore.events.find((e) => e.id === calEventId);

    const optimistic: Task = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    const nextTasks = prevTasks.map((t) => (t.id === taskId ? optimistic : t));
    set({ tasks: nextTasks, lastError: null });
    await tasksPersistence.save(nextTasks);

    let calPersistedOk = true;
    try {
      if (startUtcIso && endUtcIso) {
        const updatedEvent: CalendarEvent = {
          id: calEventId,
          calendarId: optimistic.projectId === 'proj-personal' ? 'cal-personal' : 'cal-work',
          source: 'internal',
          title: optimistic.title,
          description: optimistic.description
            ? `${optimistic.description}\n[Task Priority: ${optimistic.priority.toUpperCase()} | Energy: ${optimistic.requiredEnergy.toUpperCase()}]`
            : `[Task Priority: ${optimistic.priority.toUpperCase()} | Energy: ${optimistic.requiredEnergy.toUpperCase()}]`,
          startTime: startUtcIso,
          endTime: endUtcIso,
          isAllDay: false,
          category: optimistic.taskCategory || optimistic.category || 'deep_work',
          color:
            optimistic.priority === 'urgent'
              ? '#EF4444'
              : optimistic.requiredEnergy === 'high'
                ? '#8B5CF6'
                : '#4A752E',
        };
        calendarStore.addEvent(updatedEvent);
        calPersistedOk = await calendarService.upsertEvent(updatedEvent);
      } else if (prevCalEvent || existing.scheduledEventId) {
        await calendarStore.removeEvent(calEventId);
      }

      if (!calPersistedOk) {
        throw new Error('Failed to sync calendar block for edited task.');
      }

      await taskService.updateTask(taskId, updates);
      const timeChanged =
        (existing.scheduledStartTime || '') !== (updates.scheduledStartTime || '') ||
        (existing.dueDate || '') !== (updates.dueDate || '');
      if (timeChanged && existing.scheduledStartTime) {
        const undoAction = createUndoTaskAction(
          'move',
          `Moved "${existing.title}"`,
          [existing],
          prevCalEvent ? [prevCalEvent] : []
        );
        clearUndoDeleteTimer();
        set({ pendingUndo: undoAction, recentlyDeletedTask: null });
        undoDeleteTimer = setTimeout(() => {
          if (get().pendingUndo?.id === undoAction.id) {
            set({ pendingUndo: null, recentlyDeletedTask: null });
          }
          undoDeleteTimer = null;
        }, 5000);
      }
      void useAdaptiveEnergyStore.getState().recordTaskChange(existing, optimistic);
      void lifecycleHooks.onTaskSaved?.(optimistic);
      return optimistic;
    } catch (err: any) {
      set({ tasks: prevTasks, lastError: err?.message || 'Failed to save task edits.' });
      await tasksPersistence.save(prevTasks);
      if (prevCalEvent) {
        calendarStore.addEvent(prevCalEvent);
      } else {
        useCalendarStore.setState((s) => ({
          events: s.events.filter((e) => e.id !== calEventId),
        }));
      }
      throw err;
    }
  },

  duplicateTask: async (taskId: string): Promise<Task | null> => {
    const source = get().tasks.find((t) => t.id === taskId);
    if (!source) return null;

    const input = buildDuplicatedTaskInput(source);
    const created = await get().createTask(input);

    if (created.scheduledStartTime && created.scheduledEndTime) {
      const calEvent: CalendarEvent = {
        id: `event-task-${created.id}`,
        calendarId: created.projectId === 'proj-personal' ? 'cal-personal' : 'cal-work',
        source: 'internal',
        title: created.title,
        description: created.description || undefined,
        startTime: created.scheduledStartTime,
        endTime: created.scheduledEndTime,
        isAllDay: false,
        category: created.taskCategory || created.category || 'deep_work',
        color:
          created.priority === 'urgent'
            ? '#EF4444'
            : created.requiredEnergy === 'high'
              ? '#8B5CF6'
              : '#4A752E',
      };
      useCalendarStore.getState().addEvent(calEvent);
      await calendarService.upsertEvent(calEvent);
      await get().updateTask(created.id, {
        scheduledEventId: calEvent.id,
        scheduled_event_id: calEvent.id,
      });
    }

    return created;
  },

  deleteTask: async (taskId: string) => {
    const prevTasks = get().tasks;
    const removed = prevTasks.find((t) => t.id === taskId);
    if (!removed) return;

    const calEventId = removed.scheduledEventId || `event-task-${taskId}`;
    const prevCalEvent = useCalendarStore.getState().events.find((e) => e.id === calEventId);

    const updated = prevTasks.filter((t) => t.id !== taskId);
    clearUndoDeleteTimer();
    const undoAction = createUndoTaskAction(
      'delete',
      `Deleted "${removed.title}"`,
      [removed],
      prevCalEvent ? [prevCalEvent] : []
    );
    set({
      tasks: updated,
      lastError: null,
      recentlyDeletedTask: {
        task: removed,
        calendarEvent: prevCalEvent,
        expiresAt: undoAction.expiresAt,
      },
      pendingUndo: undoAction,
    });
    await tasksPersistence.save(updated);

    undoDeleteTimer = setTimeout(() => {
      const currentUndo = get().pendingUndo;
      if (currentUndo && currentUndo.id === undoAction.id) {
        set({ recentlyDeletedTask: null, pendingUndo: null });
      }
      undoDeleteTimer = null;
    }, 5000);

    try {
      await taskService.deleteTask(taskId);
      await useCalendarStore.getState().removeEvent(calEventId);
      void lifecycleHooks.onTaskDeleted?.(removed);
    } catch (err: any) {
      clearUndoDeleteTimer();
      set({
        tasks: prevTasks,
        recentlyDeletedTask: null,
        pendingUndo: null,
        lastError: err?.message || 'Failed to delete task',
      });
      await tasksPersistence.save(prevTasks);
      if (prevCalEvent) {
        useCalendarStore.getState().addEvent(prevCalEvent);
      }
      throw err;
    }
  },

  undoDeleteTask: async () => {
    await get().performUndo();
  },

  dismissUndoDelete: () => {
    get().dismissUndo();
  },

  recordMoveUndo: (
    previousTasks: Task[],
    previousCalendarEvents: CalendarEvent[] = [],
    message?: string
  ) => {
    if (previousTasks.length === 0) return;
    clearUndoDeleteTimer();
    const label =
      message ||
      (previousTasks.length === 1
        ? `Moved "${previousTasks[0].title}"`
        : 'Schedule updated');
    const undoAction = createUndoTaskAction('move', label, previousTasks, previousCalendarEvents);
    set({ pendingUndo: undoAction, recentlyDeletedTask: null });
    undoDeleteTimer = setTimeout(() => {
      if (get().pendingUndo?.id === undoAction.id) {
        set({ pendingUndo: null });
      }
      undoDeleteTimer = null;
    }, 5000);
  },

  performUndo: async () => {
    const action = get().pendingUndo;
    if (!action) return;

    clearUndoDeleteTimer();
    set({ pendingUndo: null, recentlyDeletedTask: null });

    try {
      if (action.kind === 'delete') {
        const restoredList: Task[] = [];
        for (const oldTask of action.previousTasks) {
          const restored = await taskService.createTask({ ...oldTask });
          restoredList.push(restored);
          void lifecycleHooks.onTaskSaved?.(restored);
        }
        const restoredIds = new Set(restoredList.map((t) => t.id));
        const nextTasks = [...restoredList, ...get().tasks.filter((t) => !restoredIds.has(t.id))];
        set({ tasks: nextTasks, lastError: null });
        await tasksPersistence.save(nextTasks);

        for (const ev of action.previousCalendarEvents) {
          useCalendarStore.getState().addEvent(ev);
          await calendarService.upsertEvent(ev);
        }
        return;
      }

      const tasksBeforeUndo = get().tasks;
      const nextTasks = applyUndoToTaskList(tasksBeforeUndo, action);
      set({ tasks: nextTasks, lastError: null });
      // Undoing a completion or move also takes back the behavior evidence it recorded
      for (const prevTask of action.previousTasks) {
        const current = tasksBeforeUndo.find((t) => t.id === prevTask.id);
        if (current) void useAdaptiveEnergyStore.getState().revertTaskChange(prevTask, current);
      }
      await tasksPersistence.save(nextTasks);

      for (const prevTask of action.previousTasks) {
        if (action.kind === 'complete') {
          await taskService.updateTask(prevTask.id, {
            isCompleted: Boolean(prevTask.isCompleted),
            is_completed: Boolean(prevTask.isCompleted),
            completedAt: prevTask.completedAt,
          });
        } else {
          const hadSchedule = Boolean(prevTask.scheduledStartTime || prevTask.scheduled_start);
          await taskService.updateTask(prevTask.id, {
            scheduledEventId: prevTask.scheduledEventId,
            scheduledStartTime: prevTask.scheduledStartTime,
            scheduledEndTime: prevTask.scheduledEndTime,
            scheduled_start: prevTask.scheduled_start,
            scheduled_end: prevTask.scheduled_end,
            dueDate: prevTask.dueDate,
            isInPeakWindow: prevTask.isInPeakWindow,
            is_in_peak_window: prevTask.is_in_peak_window,
            clearSchedule: !hadSchedule,
          } as Partial<Task> & { clearSchedule?: boolean });

          const calEventId = prevTask.scheduledEventId || `event-task-${prevTask.id}`;
          const prevCal = action.previousCalendarEvents.find((e) => e.id === calEventId);
          if (prevCal) {
            useCalendarStore.getState().addEvent(prevCal);
            await calendarService.upsertEvent(prevCal);
          } else if (!hadSchedule) {
            await useCalendarStore.getState().removeEvent(calEventId);
          }
        }
        void lifecycleHooks.onTaskSaved?.(prevTask);
      }
    } catch (err: any) {
      set({ lastError: err?.message || 'Could not undo the last action.' });
    }
  },

  dismissUndo: () => {
    clearUndoDeleteTimer();
    set({ pendingUndo: null, recentlyDeletedTask: null });
  },

  toggleTaskCompletion: async (taskId: string) => {
    const task = get().tasks.find((t) => t.id === taskId);
    if (!task) return;

    const nextCompleted = !task.isCompleted;
    await get().updateTask(taskId, {
      isCompleted: nextCompleted,
      is_completed: nextCompleted,
      completedAt: nextCompleted ? new Date().toISOString() : undefined,
    });

    if (nextCompleted) {
      clearUndoDeleteTimer();
      const undoAction = createUndoTaskAction('complete', `Completed "${task.title}"`, [task], []);
      set({ pendingUndo: undoAction, recentlyDeletedTask: null });
      undoDeleteTimer = setTimeout(() => {
        if (get().pendingUndo?.id === undoAction.id) {
          set({ pendingUndo: null });
        }
        undoDeleteTimer = null;
      }, 5000);
    }
  },

  moveTaskBetweenProjects: async (taskId: string, targetProjectId: string) => {
    await get().updateTask(taskId, { projectId: targetProjectId });
  },

  scheduleTaskToTimeline: async (
    taskId: string,
    targetDateOrIso?: string,
    explicitTimeHHMM?: string,
    skipMoveUndo: boolean = false
  ) => {
    const task = get().tasks.find((t) => t.id === taskId);
    if (!task) return;

    const timeZone = getDeviceTimezone();
    const energyStore = useEnergyStore.getState();
    const calendarStore = useCalendarStore.getState();
    const routine = energyStore.activeRoutineAtom;
    const durationMin = Math.max(
      5,
      Math.min(480, task.durationMinutes || task.estimatedDurationMinutes || 45)
    );

    let dateStr =
      calendarStore.selectedDateAtom || getLocalDateString(new Date(), timeZone);
    let startTimeStr: string | undefined = explicitTimeHHMM;

    if (targetDateOrIso) {
      if (targetDateOrIso.includes('T')) {
        const parsed = utcIsoToLocalParts(targetDateOrIso, timeZone);
        if (parsed) {
          dateStr = parsed.dateStr;
          if (!startTimeStr) {
            startTimeStr = parsed.hhmm;
          }
        }
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(targetDateOrIso)) {
        dateStr = targetDateOrIso;
      }
    }

    if (!startTimeStr) {
      const nowParts = getLocalTimeParts(new Date(), timeZone);
      const isTargetToday = dateStr === nowParts.dateStr;
      const otherOccupied = [
        ...get()
          .tasks.filter((t) => t.id !== taskId && !t.isCompleted && t.scheduledStartTime)
          .map((t) => ({
            id: t.id,
            title: t.title,
            startTime: t.scheduledStartTime,
            endTime: t.scheduledEndTime,
            durationMinutes: t.durationMinutes || t.estimatedDurationMinutes || 30,
          })),
        ...calendarStore.events
          .filter((ev) => !ev.isAllDay && ev.id !== `event-task-${task.id}`)
          .map((ev) => ({
            id: ev.id,
            title: ev.title,
            startTime: ev.startTime,
            endTime: ev.endTime,
          })),
        ...expandTimetableClassesForWindow(
          useTimetableStore.getState().classes,
          dateStr,
          dateStr,
          timeZone
        ).map((ev) => ({
          id: ev.id,
          title: ev.title,
          startTime: ev.startTime,
          endTime: ev.endTime,
        })),
      ];

      const best = findBestSlot({
        taskTitle: task.title,
        category: task.taskCategory || task.category || 'deep_work',
        durationMinutes: durationMin,
        currentDate: dateStr,
        nowMinutes: isTargetToday ? nowParts.minutesFromMidnight : 0,
        routine,
        existingSlots: otherOccupied,
        biometrics: energyStore.dailyBiometrics,
        boosts: energyStore.selectedEnergyBoostOptionsAtom,
        timeZone,
        adaptiveProfile: useAdaptiveEnergyStore.getState().profile,
      });

      startTimeStr = best.suggested_start_time;
    }

    const endTimeStr = addMinutesToTime(startTimeStr, durationMin);
    const startUtcIso = zonedDateTimeToUtcIso(dateStr, startTimeStr, timeZone);
    const startMs = new Date(startUtcIso).getTime();
    const endUtcIso = new Date(startMs + durationMin * 60 * 1000).toISOString();

    const phases = calculateCircadianPhases(routine);
    const startH = timeToDecimalHour(startTimeStr);
    const peakStartH = timeToDecimalHour(phases.morningPeakFocus.start);
    const peakEndH = timeToDecimalHour(phases.morningPeakFocus.end);
    const isInPeak = isHourInWindow(startH, peakStartH, peakEndH);

    const prevTaskSnapshot = { ...task };
    const newCalendarEvent: CalendarEvent = {
      id: `event-task-${task.id}`,
      calendarId: task.projectId === 'proj-personal' ? 'cal-personal' : 'cal-work',
      source: 'internal',
      title: task.title,
      description: task.description
        ? `${task.description}\n[Task Priority: ${task.priority.toUpperCase()} | Energy: ${task.requiredEnergy.toUpperCase()}]`
        : `[Task Priority: ${task.priority.toUpperCase()} | Energy: ${task.requiredEnergy.toUpperCase()}]`,
      startTime: startUtcIso,
      endTime: endUtcIso,
      isAllDay: false,
      category: task.taskCategory || task.category || 'deep_work',
      color:
        task.priority === 'urgent'
          ? '#EF4444'
          : task.requiredEnergy === 'high'
            ? '#8B5CF6'
            : '#4A752E',
    };

    const prevCalEvent = calendarStore.events.find((e) => e.id === newCalendarEvent.id);

    calendarStore.addEvent(newCalendarEvent);
    const calOk = await calendarService.upsertEvent(newCalendarEvent);
    if (!calOk) {
      calendarStore.removeEvent(newCalendarEvent.id);
      set({ lastError: 'Failed to persist scheduled calendar block' });
      return;
    }

    await get().updateTask(taskId, {
      scheduledEventId: newCalendarEvent.id,
      scheduledStartTime: startUtcIso,
      scheduledEndTime: endUtcIso,
      scheduled_start: startUtcIso,
      scheduled_end: endUtcIso,
      dueDate: task.dueDate || dateStr,
      isInPeakWindow: isInPeak,
      is_in_peak_window: isInPeak,
    });

    if (!skipMoveUndo) {
      get().recordMoveUndo(
        [prevTaskSnapshot],
        prevCalEvent ? [{ ...prevCalEvent }] : [],
        `Moved "${task.title}"`
      );
    }

    void endTimeStr;
  },

  syncExternalTodos: async () => {
    set({ isSyncingTodosAtom: true });
    try {
      await Promise.all([taskService.syncTodoist(), taskService.syncClickUp()]);
      const currentProcessed = get().processedIdsAtom;
      const newProcessed = Array.from(
        new Set([...currentProcessed, ...get().tasks.map((t) => t.id)])
      );

      set({
        isSyncingTodosAtom: false,
        hasFirstTodoSyncFinishedAtom: true,
        processedIdsAtom: newProcessed,
      });

      await Promise.all([
        hasFirstTodoSyncPersistence.save(true),
        processedIdsPersistence.save(newProcessed),
      ]);
    } catch {
      set({ isSyncingTodosAtom: false });
    }
  },

  taskPrioritySelector: (projectIdFilter?: string): TaskPriorityBuckets => {
    const { tasks, selectedProjectId } = get();
    const filter = projectIdFilter !== undefined ? projectIdFilter : selectedProjectId;
    const today = getLocalDateString(new Date(), getDeviceTimezone());

    const targetTasks =
      filter && filter !== 'all' ? tasks.filter((t) => t.projectId === filter) : tasks;

    const buckets: TaskPriorityBuckets = {
      overdue: [],
      urgent: [],
      high: [],
      medium: [],
      low: [],
      completed: [],
    };

    for (const task of targetTasks) {
      if (task.isCompleted) {
        buckets.completed.push(task);
        continue;
      }

      if (task.dueDate && task.dueDate < today) {
        buckets.overdue.push(task);
      }

      if (task.priority === 'urgent') {
        buckets.urgent.push(task);
      } else if (task.priority === 'high') {
        buckets.high.push(task);
      } else if (task.priority === 'medium') {
        buckets.medium.push(task);
      } else {
        buckets.low.push(task);
      }
    }

    const sortFn = (a: Task, b: Task) => {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      const energyWeight = { high: 3, medium: 2, low: 1 };
      return (energyWeight[b.requiredEnergy] || 0) - (energyWeight[a.requiredEnergy] || 0);
    };

    buckets.overdue.sort(sortFn);
    buckets.urgent.sort(sortFn);
    buckets.high.sort(sortFn);
    buckets.medium.sort(sortFn);
    buckets.low.sort(sortFn);

    return buckets;
  },

  overdueTasksCountSelector: () => {
    const today = getLocalDateString(new Date(), getDeviceTimezone());
    return get().tasks.filter((t) => !t.isCompleted && t.dueDate && t.dueDate < today).length;
  },
}));
