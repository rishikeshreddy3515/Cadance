export const NOTIFICATION_CHANNELS = {
  taskStart: {
    id: 'task-start',
    name: 'Task Start Reminders',
    description: 'Lead-time alerts before your scheduled tasks start.',
  },
  energyPeak: {
    id: 'energy-peak',
    name: 'Energy Peak Windows',
    description: 'Notifications when your circadian focus peak begins.',
  },
  dailyPlan: {
    id: 'daily-plan',
    name: 'Daily Planning',
    description: 'Morning prompt to review and align your daily plan.',
  },
  overdue: {
    id: 'overdue',
    name: 'Overdue Task Nudges',
    description: 'Follow-up reminders when scheduled tasks slip.',
  },
  focusSession: {
    id: 'focus-session',
    name: 'Focus Timer',
    description: 'Ongoing timer and completion alerts for focus sessions.',
  },
} as const;

export const NOTIFICATION_COPY = {
  taskStart: (taskTitle: string, leadMinutes: number) => ({
    title: leadMinutes > 0 ? `In ${leadMinutes}m: ${taskTitle}` : `Starting now: ${taskTitle}`,
    body: 'Tap to open your task or start a focus timer.',
  }),
  energyPeak: (peakStart: string, peakEnd: string) => ({
    title: 'Peak Focus Window Open',
    body: `Your circadian energy peak runs ${peakStart}–${peakEnd}. Protect this block for deep work.`,
  }),
  dailyPlan: (pendingCount: number) => ({
    title: 'Plan Today Around Your Energy',
    body:
      pendingCount > 0
        ? `You have ${pendingCount} task${pendingCount === 1 ? '' : 's'} ready to slot today.`
        : 'Set your top deep-work priority for today’s peak window.',
  }),
  overdueNudge: (taskCount: number, firstTitle?: string) => ({
    title:
      taskCount === 1 && firstTitle
        ? `Slipped past schedule: ${firstTitle}`
        : `${taskCount} tasks slipped past schedule`,
    body: 'Open Cadence to mark them done or replan around your remaining energy.',
  }),
  focusOngoing: (taskTitle: string) => ({
    title: `Focusing: ${taskTitle}`,
    body: 'Focus timer running — tap to return to Cadence.',
  }),
  focusComplete: (taskTitle: string, elapsedMinutes: number) => ({
    title: `Focus Complete: ${taskTitle}`,
    body: `${elapsedMinutes} min logged. Mark Done or Partly Done when ready.`,
  }),
} as const;
