export const NOTIFICATION_CHANNELS = {
  taskStart: {
    id: 'task-start',
    name: 'Task start reminders',
    description: 'Alerts before your scheduled tasks start.',
  },
  energyPeak: {
    id: 'energy-peak',
    name: 'Best focus time',
    description: 'Alerts when your best focus window starts.',
  },
  dailyPlan: {
    id: 'daily-plan',
    name: 'Daily planning',
    description: 'Morning prompt to review your daily plan.',
  },
  overdue: {
    id: 'overdue',
    name: 'Task check-ins',
    description: 'Gentle check-ins for tasks that still need a time.',
  },
  focusSession: {
    id: 'focus-session',
    name: 'Focus timer',
    description: 'Ongoing timer and completion alerts.',
  },
} as const;

export const NOTIFICATION_COPY = {
  taskStart: (taskTitle: string, leadMinutes: number) => ({
    title: leadMinutes > 0 ? `In ${leadMinutes}m: ${taskTitle}` : `Starting now: ${taskTitle}`,
    body: 'Tap to open your task or start.',
  }),
  energyPeak: (peakStart: string, peakEnd: string) => ({
    title: 'Best focus time starts now',
    body: `Your highest-energy hours run ${peakStart}–${peakEnd}. Good time for hard work.`,
  }),
  dailyPlan: (pendingCount: number) => ({
    title: 'Plan today around your energy',
    body:
      pendingCount > 0
        ? `You have ${pendingCount} task${pendingCount === 1 ? '' : 's'} ready for today.`
        : 'Pick your main focus task for today.',
  }),
  overdueNudge: (taskCount: number, firstTitle?: string) => ({
    title:
      taskCount === 1 && firstTitle
        ? `Still open: ${firstTitle}`
        : `${taskCount} tasks are still open`,
    body: 'Open Cadence to mark them done or pick a new time.',
  }),
  focusOngoing: (taskTitle: string) => ({
    title: `Working on: ${taskTitle}`,
    body: 'Timer is running. Tap to return to Cadence.',
  }),
  focusComplete: (taskTitle: string, elapsedMinutes: number) => ({
    title: `Time is up: ${taskTitle}`,
    body: `${elapsedMinutes} min logged. Mark done when you are ready.`,
  }),
} as const;
