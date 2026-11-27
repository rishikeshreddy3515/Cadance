import type { CalendarEvent } from '../types/calendar.ts';
import type { Task } from '../types/task.ts';

export type UndoActionKind = 'delete' | 'complete' | 'move';

export interface UndoTaskAction {
  id: string;
  kind: UndoActionKind;
  message: string;
  previousTasks: Task[];
  previousCalendarEvents: CalendarEvent[];
  expiresAt: number;
}

export function createUndoTaskAction(
  kind: UndoActionKind,
  message: string,
  previousTasks: Task[],
  previousCalendarEvents: CalendarEvent[] = [],
  nowMs: number = Date.now(),
  ttlMs: number = 5000
): UndoTaskAction {
  return {
    id: `undo-${kind}-${nowMs}`,
    kind,
    message,
    previousTasks: previousTasks.map((t) => ({ ...t })),
    previousCalendarEvents: previousCalendarEvents.map((e) => ({ ...e })),
    expiresAt: nowMs + ttlMs,
  };
}

export function applyUndoToTaskList(
  currentTasks: Task[],
  action: UndoTaskAction
): Task[] {
  if (action.kind === 'delete') {
    const restoredIds = new Set(action.previousTasks.map((t) => t.id));
    return [...action.previousTasks, ...currentTasks.filter((t) => !restoredIds.has(t.id))];
  }

  const prevById = new Map(action.previousTasks.map((t) => [t.id, t]));
  const updated = currentTasks.map((t) => prevById.get(t.id) || t);
  for (const prev of action.previousTasks) {
    if (!updated.some((t) => t.id === prev.id)) {
      updated.unshift(prev);
    }
  }
  return updated;
}
