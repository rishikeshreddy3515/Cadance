import React, { useCallback, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ChevronDown, ChevronUp, Trash2, X } from 'lucide-react-native';
import { SafeAreaView, useSafeInsets } from '../components/common/SafeArea';
import { TimeField } from '../components/common/TimeField';
import { DateField } from '../components/common/DateField';
import { DurationPicker } from '../components/common/DurationPicker';
import { useTheme } from '../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { ACTIVITY_COLORS, CadenceActivity } from '../theme/colors';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { PillButton } from '../components/ui/PillButton';
import { Chip } from '../components/ui/Chip';
import { GradientFill } from '../components/ui/GradientFill';
import { withAlpha } from '../theme/tokens';
import { useTaskStore } from '../store/useTaskStore';
import { useEnergyStore } from '../store/useEnergyStore';
import { useAdaptiveEnergyStore } from '../store/useAdaptiveEnergyStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useTimetableStore } from '../store/useTimetableStore';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';
import { aiScheduler, BestSlotResult } from '../services/aiScheduler';
import {
  getDeviceTimezone,
  getLocalDateString,
  getLocalTimeParts,
  shiftDateString,
  utcIsoToLocalParts,
  zonedDateTimeToUtcIso,
} from '../utils/timezone';
import {
  detectScheduleConflicts,
  isValidDateStr,
  isValidTimeHHMM,
  normalizeHHMM,
} from '../utils/taskEditing';
import {
  formatDateForDisplay,
  formatTimeForDisplay,
  validateTaskWindowBeforeBedtime,
} from '../utils/timePickerUtils';
import type { Task, TaskEnergyDemand, TaskPriority, TaskRepeatRule } from '../types/task';

interface NewTaskScreenProps {
  editingTask?: Task | null;
  onClose?: () => void;
  onScheduled?: (taskTitle: string) => void;
}

const REPEAT_OPTIONS: { key: TaskRepeatRule; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekdays', label: 'Weekdays' },
  { key: 'weekly', label: 'Weekly' },
];

const ACTIVITY_OPTIONS: { key: CadenceActivity; label: string }[] = [
  { key: 'deep_work', label: 'Focus' },
  { key: 'creative_work', label: 'Creative' },
  { key: 'learning', label: 'Learning' },
  { key: 'exercise', label: 'Exercise' },
  { key: 'recovery', label: 'Recovery' },
  { key: 'meals', label: 'Meals' },
  { key: 'administration', label: 'Admin' },
  { key: 'personal', label: 'Personal' },
];

export const NewTaskScreen: React.FC<NewTaskScreenProps> = ({
  editingTask,
  onClose,
  onScheduled,
}) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();
  const tasks = useTaskStore((s) => s.tasks);
  const projects = useTaskStore((s) => s.projects);
  const labels = useTaskStore((s) => s.labels);
  const createTask = useTaskStore((s) => s.createTask);
  const editTask = useTaskStore((s) => s.editTask);
  const deleteTask = useTaskStore((s) => s.deleteTask);
  const scheduleTaskToTimeline = useTaskStore((s) => s.scheduleTaskToTimeline);
  const activeRoutineAtom = useEnergyStore((s) => s.activeRoutineAtom);
  const dailyBiometrics = useEnergyStore((s) => s.dailyBiometrics);
  const selectedEnergyBoostOptionsAtom = useEnergyStore((s) => s.selectedEnergyBoostOptionsAtom);
  const adaptiveProfile = useAdaptiveEnergyStore((s) => s.profile);
  const calendarEvents = useCalendarStore((s) => s.events);
  const timetableClasses = useTimetableStore((s) => s.classes);

  const timeZone = getDeviceTimezone();
  const todayStr = getLocalDateString(new Date(), timeZone);
  const tomorrowStr = shiftDateString(todayStr, 1);

  const initialScheduledParts = useMemo(() => {
    const raw = editingTask?.scheduledStartTime || editingTask?.scheduled_start;
    return raw ? utcIsoToLocalParts(raw, timeZone) : null;
  }, [editingTask, timeZone]);

  const [title, setTitle] = useState(editingTask?.title || '');
  const [description, setDescription] = useState(editingTask?.description || '');
  const [selectedActivity, setSelectedActivity] = useState<CadenceActivity>(
    (editingTask?.taskCategory || editingTask?.category || 'deep_work') as CadenceActivity
  );
  const [durationMinutes, setDurationMinutes] = useState(
    editingTask?.durationMinutes || editingTask?.estimatedDurationMinutes || 45
  );
  const [priority, setPriority] = useState<TaskPriority>(editingTask?.priority || 'high');
  const [requiredEnergy, setRequiredEnergy] = useState<TaskEnergyDemand>(
    editingTask?.requiredEnergy || 'high'
  );
  const [projectId, setProjectId] = useState<string>(editingTask?.projectId || 'proj-work');
  const [labelIds, setLabelIds] = useState<string[]>(editingTask?.labelIds || []);
  const [repeatRule, setRepeatRule] = useState<TaskRepeatRule>(editingTask?.repeatRule || 'none');

  const [isPickingTime, setIsPickingTime] = useState(Boolean(initialScheduledParts));
  const [pickedDate, setPickedDate] = useState<string>(
    initialScheduledParts?.dateStr || editingTask?.dueDate || todayStr
  );
  const [pickedTime, setPickedTime] = useState<string>(initialScheduledParts?.hhmm || '');
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const buildOccupiedForDate = useCallback(
    (targetDate: string) => {
      const timetableEvents = expandTimetableClassesForWindow(
        timetableClasses,
        targetDate,
        targetDate,
        timeZone
      );
      return [
        ...tasks
          .filter((t) => !t.isCompleted && t.id !== editingTask?.id && t.scheduledStartTime)
          .map((t) => ({
            id: t.id,
            title: t.title,
            startTime: t.scheduledStartTime,
            endTime: t.scheduledEndTime,
            durationMinutes: t.durationMinutes || t.estimatedDurationMinutes,
            isCompleted: t.isCompleted,
            category: t.taskCategory,
          })),
        ...[...calendarEvents, ...timetableEvents]
          .filter((ev) => !ev.isAllDay && ev.id !== editingTask?.scheduledEventId)
          .map((ev) => ({
            id: ev.id,
            title: ev.title,
            startTime: ev.startTime,
            endTime: ev.endTime,
          })),
      ];
    },
    [timetableClasses, timeZone, tasks, editingTask?.id, editingTask?.scheduledEventId, calendarEvents]
  );

  const proposal = useMemo<{ dateStr: string; slot: BestSlotResult }>(() => {
    const nowParts = getLocalTimeParts(new Date(), timeZone);
    const todayOccupied = buildOccupiedForDate(todayStr);
    const todayCandidate = aiScheduler.getDeterministicBestSlot({
      taskTitle: title.trim() || 'Task',
      category: selectedActivity,
      durationMinutes,
      currentDate: todayStr,
      nowMinutes: nowParts.minutesFromMidnight,
      timeZone,
      routine: activeRoutineAtom,
      biometrics: dailyBiometrics,
      boosts: selectedEnergyBoostOptionsAtom,
      adaptiveProfile,
      existingTasks: todayOccupied,
    });

    const todayTime = normalizeHHMM(todayCandidate.suggested_start_time || '09:00');
    const todayStartIso = zonedDateTimeToUtcIso(todayStr, todayTime, timeZone);
    const excludeIds = editingTask
      ? [editingTask.id, editingTask.scheduledEventId || `event-task-${editingTask.id}`]
      : [];
    const todayConflict = detectScheduleConflicts(
      todayStartIso,
      durationMinutes,
      todayOccupied,
      excludeIds,
      timeZone
    );
    const todayBedtime = validateTaskWindowBeforeBedtime(
      todayTime,
      durationMinutes,
      activeRoutineAtom?.wakeTime || '06:30',
      activeRoutineAtom?.sleepTime || '22:30'
    );

    if (!todayConflict.hasConflict && todayBedtime.valid) {
      return { dateStr: todayStr, slot: todayCandidate };
    }

    const tomorrowOccupied = buildOccupiedForDate(tomorrowStr);
    const tomorrowCandidate = aiScheduler.getDeterministicBestSlot({
      taskTitle: title.trim() || 'Task',
      category: selectedActivity,
      durationMinutes,
      currentDate: tomorrowStr,
      nowMinutes: 0,
      timeZone,
      routine: activeRoutineAtom,
      biometrics: dailyBiometrics,
      boosts: selectedEnergyBoostOptionsAtom,
      adaptiveProfile,
      existingTasks: tomorrowOccupied,
    });
    return { dateStr: tomorrowStr, slot: tomorrowCandidate };
  }, [
    selectedActivity,
    durationMinutes,
    activeRoutineAtom,
    dailyBiometrics,
    selectedEnergyBoostOptionsAtom,
    adaptiveProfile,
    buildOccupiedForDate,
    todayStr,
    tomorrowStr,
    timeZone,
    title,
    editingTask,
  ]);

  const effectiveDate = isPickingTime && pickedTime ? pickedDate : proposal.dateStr;
  const effectiveTime =
    isPickingTime && pickedTime ? pickedTime : proposal.slot.suggested_start_time || '09:00';

  const dayWord =
    effectiveDate === todayStr
      ? 'today'
      : effectiveDate === tomorrowStr
        ? 'tomorrow'
        : formatDateForDisplay(effectiveDate);

  const sleepWindowValidation = useMemo(
    () =>
      validateTaskWindowBeforeBedtime(
        effectiveTime,
        durationMinutes,
        activeRoutineAtom?.wakeTime || '06:30',
        activeRoutineAtom?.sleepTime || '22:30'
      ),
    [effectiveTime, durationMinutes, activeRoutineAtom]
  );

  const conflictResult = useMemo(() => {
    if (!isValidDateStr(effectiveDate) || !isValidTimeHHMM(effectiveTime)) {
      return { hasConflict: false, conflictingTitles: [], summary: null };
    }
    const cleanTime = normalizeHHMM(effectiveTime);
    const startUtcIso = zonedDateTimeToUtcIso(effectiveDate, cleanTime, timeZone);
    const excludeIds = editingTask
      ? [editingTask.id, editingTask.scheduledEventId || `event-task-${editingTask.id}`]
      : [];
    const occupied = buildOccupiedForDate(effectiveDate);
    return detectScheduleConflicts(startUtcIso, durationMinutes, occupied, excludeIds, timeZone);
  }, [
    effectiveDate,
    effectiveTime,
    durationMinutes,
    editingTask,
    timeZone,
    buildOccupiedForDate,
  ]);

  const handleSave = async (withSchedule: boolean = true) => {
    const finalTitle = title.trim();
    if (!finalTitle) {
      setFormError('Enter what needs doing first.');
      return;
    }

    if (withSchedule) {
      if (!isValidDateStr(effectiveDate) || !isValidTimeHHMM(effectiveTime)) {
        setFormError('Pick a valid date and time.');
        return;
      }
      if (!sleepWindowValidation.valid) {
        setFormError(sleepWindowValidation.error || 'Selected time falls outside waking hours.');
        return;
      }
    }

    setFormError(null);
    setIsSubmitting(true);
    try {
      const normalizedTime = withSchedule ? normalizeHHMM(effectiveTime) : undefined;
      if (editingTask) {
        await editTask(editingTask.id, {
          title: finalTitle,
          description: description.trim() || undefined,
          category: selectedActivity,
          priority,
          requiredEnergy,
          projectId,
          labelIds,
          durationMinutes,
          dueDate: effectiveDate,
          scheduledDate: effectiveDate,
          scheduledTime: normalizedTime,
          isScheduled: withSchedule,
          repeatRule,
        });
      } else {
        const task = await createTask({
          title: finalTitle,
          description: description.trim() || undefined,
          priority,
          requiredEnergy,
          projectId,
          labelIds,
          estimatedDurationMinutes: durationMinutes,
          durationMinutes,
          taskCategory: selectedActivity,
          dueDate: effectiveDate,
          repeatRule,
          source: withSchedule && !isPickingTime ? 'ai' : 'manual',
        });

        if (withSchedule && normalizedTime) {
          await scheduleTaskToTimeline(task.id, effectiveDate, normalizedTime, true);
        }
      }

      onScheduled?.(finalTitle);
      onClose?.();
    } catch (e: any) {
      setFormError(e?.message || 'Unable to save task. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTask || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await deleteTask(editingTask.id);
      onClose?.();
    } catch (e: any) {
      setFormError(e?.message || 'Unable to delete task right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleLabel = (id: string) => {
    setLabelIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Two weeks of tall date pills for quick picking; DateField below covers anything further out.
  const datePills = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const dateStr = shiftDateString(todayStr, i);
        const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(
          new Date(`${dateStr}T12:00:00Z`)
        );
        return { dateStr, weekday: i === 0 ? 'Today' : weekday, day: String(Number(dateStr.slice(8))) };
      }),
    [todayStr]
  );

  const moreSummary = useMemo(() => {
    const parts: string[] = [];
    const catSpec = ACTIVITY_OPTIONS.find((a) => a.key === selectedActivity);
    if (catSpec) parts.push(catSpec.label);
    parts.push(priority.charAt(0).toUpperCase() + priority.slice(1));
    parts.push(requiredEnergy === 'low' ? 'Light' : requiredEnergy === 'high' ? 'Heavy' : 'Medium');
    if (repeatRule !== 'none') parts.push(repeatRule);
    return parts.join(' · ');
  }, [selectedActivity, priority, requiredEnergy, repeatRule]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topNavRow}>
          <Text accessibilityRole="header" style={[styles.navTitle, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
            {editingTask ? 'Edit' : 'New'} <Text style={{ fontFamily: FONTS.urbanistBold }}>task</Text>
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[
              styles.circleBtn,
              { backgroundColor: theme.cardGlassBg, borderColor: theme.cardGlassBorder },
            ]}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <X size={20} color={theme.text} strokeWidth={2.2} />
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 24) + 16 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {formError ? (
              <View
                accessibilityLiveRegion="polite"
                style={[styles.errorBanner, { backgroundColor: withAlpha(theme.error, 0.12), borderColor: theme.error }]}
              >
                <Text style={[styles.errorText, { color: theme.error, fontFamily: FONTS.urbanistMedium }]}>
                  {formError}
                </Text>
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                What needs doing?
              </Text>
              <View
                style={[
                  styles.inputWrapper,
                  {
                    backgroundColor: theme.secondarySurface,
                    borderColor: theme.secondarySurface,
                  },
                ]}
              >
                <TextInput
                  style={[styles.titleInput, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Write project summary, review notes..."
                  placeholderTextColor={theme.secondaryText}
                  autoFocus={!editingTask}
                />
              </View>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                  How long?
                </Text>
                <Text style={[styles.durationHighlight, TABULAR_NUMS_STYLE, { color: theme.accent, fontFamily: FONTS.urbanistBold }]}>
                  {durationMinutes} min
                </Text>
              </View>

              <DurationPicker value={durationMinutes} onChange={setDurationMinutes} />
            </View>

            <View
              style={[
                styles.proposalCard,
                { backgroundColor: theme.primarySurface, borderColor: withAlpha(theme.accent, 0.55) },
              ]}
            >
              <GradientFill stops={theme.accentGradient} opacity={isDark ? 0.14 : 0.1} />
              <Chip tone="peach" label={isPickingTime && pickedTime ? 'Your pick' : 'Suggested'} />

              <Text style={[styles.proposalHeadline, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
                {isPickingTime && pickedTime ? 'Planned for' : 'Best time'}{' '}
                <Text style={{ fontFamily: FONTS.urbanistBold }}>
                  {dayWord} {formatTimeForDisplay(effectiveTime)}
                </Text>
              </Text>

              <Text style={[styles.proposalReason, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                {isPickingTime && pickedTime
                  ? `Scheduled for ${formatDateForDisplay(effectiveDate)} at ${formatTimeForDisplay(effectiveTime)}`
                  : proposal.slot.reason}
              </Text>

              <View style={styles.proposalButtonsRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Use suggested time"
                  style={[
                    styles.choiceBtn,
                    {
                      backgroundColor: !isPickingTime ? theme.accent : theme.secondarySurface,
                      borderColor: !isPickingTime ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    setIsPickingTime(false);
                    setPickedTime('');
                    setPickedDate(proposal.dateStr);
                  }}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.choiceBtnText,
                      {
                        color: !isPickingTime ? theme.onAccent : theme.text,
                        fontFamily: !isPickingTime ? FONTS.urbanistBold : FONTS.urbanistSemiBold,
                      },
                    ]}
                  >
                    Use this time
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Pick a custom date and time"
                  style={[
                    styles.choiceBtn,
                    {
                      backgroundColor: isPickingTime ? theme.accent : theme.secondarySurface,
                      borderColor: isPickingTime ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    if (!pickedTime) {
                      setPickedDate(proposal.dateStr);
                      setPickedTime(proposal.slot.suggested_start_time || '09:00');
                    }
                    setIsPickingTime(true);
                  }}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.choiceBtnText,
                      {
                        color: isPickingTime ? theme.onAccent : theme.text,
                        fontFamily: isPickingTime ? FONTS.urbanistBold : FONTS.urbanistSemiBold,
                      },
                    ]}
                  >
                    Pick a time
                  </Text>
                </TouchableOpacity>
              </View>

              {isPickingTime ? (
                <View style={styles.pickersWrap}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.datePillRow}>
                    {datePills.map((d) => {
                      const selected = d.dateStr === pickedDate;
                      return (
                        <TouchableOpacity
                          key={d.dateStr}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          accessibilityLabel={formatDateForDisplay(d.dateStr)}
                          onPress={() => {
                            setPickedDate(d.dateStr);
                            if (!pickedTime) setPickedTime(proposal.slot.suggested_start_time || '09:00');
                          }}
                          activeOpacity={0.8}
                          style={[
                            styles.datePill,
                            selected
                              ? { backgroundColor: theme.accent, borderColor: theme.accent }
                              : { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                          ]}
                        >
                          <Text
                            style={[
                              styles.datePillWeekday,
                              { color: selected ? theme.onAccent : theme.secondaryText, fontFamily: FONTS.urbanistSemiBold },
                            ]}
                          >
                            {d.weekday}
                          </Text>
                          <Text
                            style={[
                              styles.datePillDay,
                              TABULAR_NUMS_STYLE,
                              { color: selected ? theme.onAccent : theme.text, fontFamily: FONTS.urbanistBold },
                            ]}
                          >
                            {d.day}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  <DateField
                    compact
                    label="Another date"
                    value={pickedDate}
                    onChange={(d) => {
                      setPickedDate(d);
                      if (!pickedTime) setPickedTime(proposal.slot.suggested_start_time || '09:00');
                    }}
                  />
                  <TimeField
                    label="Time"
                    value={pickedTime || proposal.slot.suggested_start_time || '09:00'}
                    onChange={setPickedTime}
                    error={sleepWindowValidation.valid ? null : sleepWindowValidation.error}
                  />
                </View>
              ) : null}

              {conflictResult.hasConflict && conflictResult.summary ? (
                <View
                  style={[
                    styles.conflictBox,
                    { backgroundColor: withAlpha(theme.indicators.slump, 0.12), borderColor: theme.indicators.slump },
                  ]}
                >
                  <Text style={[styles.conflictText, { color: theme.indicators.slump, fontFamily: FONTS.urbanistSemiBold }]}>
                    {conflictResult.summary}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.primaryActions}>
              <PillButton
                size="lg"
                label={editingTask ? 'Save' : 'Add task'}
                accessibilityLabel={editingTask ? 'Save task' : 'Add task'}
                loading={isSubmitting}
                onPress={() => void handleSave(true)}
              />
              <PillButton
                variant="outline"
                label="Save without a time"
                accessibilityLabel={editingTask ? 'Remove scheduled time and save' : 'Save without a time'}
                disabled={isSubmitting}
                onPress={() => void handleSave(false)}
              />
              {editingTask ? (
                <PillButton
                  variant="danger"
                  icon={Trash2}
                  label="Delete"
                  accessibilityLabel="Delete task"
                  disabled={isSubmitting}
                  onPress={() => void handleDelete()}
                />
              ) : null}
            </View>

            <View style={[styles.moreCard, { backgroundColor: theme.cardGlassBg, borderColor: theme.cardGlassBorder }]}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: moreExpanded }}
                accessibilityLabel="More options"
                style={styles.moreHeader}
                onPress={() => setMoreExpanded((v) => !v)}
                activeOpacity={0.8}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.moreTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    More options
                  </Text>
                  {!moreExpanded ? (
                    <Text style={[styles.moreSub, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                      {moreSummary}
                    </Text>
                  ) : null}
                </View>

                {moreExpanded ? (
                  <ChevronUp size={20} color={theme.text} strokeWidth={2} />
                ) : (
                  <ChevronDown size={20} color={theme.text} strokeWidth={2} />
                )}
              </TouchableOpacity>

              {moreExpanded ? (
                <View style={styles.moreBody}>
                  <View>
                    <Text style={[styles.subLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      Notes
                    </Text>
                    <View
                      style={[
                        styles.inputWrapperMulti,
                        { backgroundColor: theme.secondarySurface, borderColor: theme.secondarySurface },
                      ]}
                    >
                      <TextInput
                        style={[styles.descriptionInput, { color: theme.text, fontFamily: FONTS.urbanistRegular }]}
                        value={description}
                        onChangeText={setDescription}
                        placeholder="Add details or links"
                        placeholderTextColor={theme.secondaryText}
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                      />
                    </View>
                  </View>

                  <View>
                    <Text style={[styles.subLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      Category
                    </Text>
                    <View style={styles.wrapRow}>
                      {ACTIVITY_OPTIONS.map((act) => {
                        const selected = selectedActivity === act.key;
                        const spec = ACTIVITY_COLORS[act.key];
                        const dot = isDark ? spec.dark : spec.light;
                        return (
                          <TouchableOpacity
                            key={act.key}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={[
                              styles.optionChip,
                              {
                                backgroundColor: selected ? theme.accent : theme.secondarySurface,
                                borderColor: selected ? theme.accent : theme.secondarySurface,
                              },
                            ]}
                            onPress={() => setSelectedActivity(act.key)}
                            activeOpacity={0.8}
                          >
                            <View style={[styles.dotSmall, { backgroundColor: selected ? theme.onAccent : dot }]} />
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onAccent : theme.text,
                                  fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                                },
                              ]}
                            >
                              {act.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  <View>
                    <Text style={[styles.subLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      Priority
                    </Text>
                    <View style={styles.priorityRow}>
                      {(['low', 'medium', 'high', 'urgent'] as const).map((p) => {
                        const selected = priority === p;
                        return (
                          <TouchableOpacity
                            key={p}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={[
                              styles.segmentBtn,
                              {
                                backgroundColor: selected ? theme.accent : theme.secondarySurface,
                                borderColor: selected ? theme.accent : theme.secondarySurface,
                              },
                            ]}
                            onPress={() => setPriority(p)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onAccent : theme.text,
                                  fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                                  textTransform: 'capitalize',
                                },
                              ]}
                            >
                              {p}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  <View>
                    <Text style={[styles.subLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      How draining is it?
                    </Text>
                    <View style={styles.priorityRow}>
                      {(['low', 'medium', 'high'] as const).map((level) => {
                        const selected = requiredEnergy === level;
                        const labelText = level === 'low' ? 'Light' : level === 'high' ? 'Heavy' : 'Medium';
                        return (
                          <TouchableOpacity
                            key={level}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={[
                              styles.segmentBtn,
                              {
                                backgroundColor: selected ? theme.accent : theme.secondarySurface,
                                borderColor: selected ? theme.accent : theme.secondarySurface,
                              },
                            ]}
                            onPress={() => setRequiredEnergy(level)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onAccent : theme.text,
                                  fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                                },
                              ]}
                            >
                              {labelText}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  <View>
                    <Text style={[styles.subLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      Project
                    </Text>
                    <View style={styles.wrapRow}>
                      {projects.map((proj) => {
                        const selected = projectId === proj.id;
                        return (
                          <TouchableOpacity
                            key={proj.id}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={[
                              styles.optionChip,
                              {
                                backgroundColor: selected ? theme.accent : theme.secondarySurface,
                                borderColor: selected ? theme.accent : theme.secondarySurface,
                              },
                            ]}
                            onPress={() => setProjectId(proj.id)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onAccent : theme.text,
                                  fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                                },
                              ]}
                            >
                              {proj.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  <View>
                    <Text style={[styles.subLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      Labels
                    </Text>
                    <View style={styles.wrapRow}>
                      {labels.map((lbl) => {
                        const selected = labelIds.includes(lbl.id);
                        return (
                          <TouchableOpacity
                            key={lbl.id}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: selected }}
                            style={[
                              styles.optionChip,
                              {
                                backgroundColor: selected ? theme.accent : theme.secondarySurface,
                                borderColor: selected ? theme.accent : theme.secondarySurface,
                              },
                            ]}
                            onPress={() => toggleLabel(lbl.id)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onAccent : theme.text,
                                  fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                                },
                              ]}
                            >
                              {lbl.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  <View>
                    <Text style={[styles.subLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      Repeat
                    </Text>
                    <View style={styles.priorityRow}>
                      {REPEAT_OPTIONS.map((opt) => {
                        const selected = repeatRule === opt.key;
                        return (
                          <TouchableOpacity
                            key={opt.key}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={[
                              styles.segmentBtn,
                              {
                                backgroundColor: selected ? theme.accent : theme.secondarySurface,
                                borderColor: selected ? theme.accent : theme.secondarySurface,
                              },
                            ]}
                            onPress={() => setRepeatRule(opt.key)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onAccent : theme.text,
                                  fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                                },
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </View>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 4 : 0,
  },
  topNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },
  navTitle: { fontSize: 32, letterSpacing: -0.5 },
  circleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    gap: 20,
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  errorText: { fontSize: 13.5 },
  section: {},
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  fieldLabel: { fontSize: 14.5, marginBottom: 10 },
  durationHighlight: { fontSize: 14.5, marginBottom: 10 },
  inputWrapper: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 18,
    minHeight: 58,
    justifyContent: 'center',
  },
  titleInput: { fontSize: 16.5 },
  proposalCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 18,
    gap: 10,
    overflow: 'hidden',
  },
  proposalHeadline: { fontSize: 24, lineHeight: 30, letterSpacing: -0.3 },
  proposalReason: { fontSize: 14, lineHeight: 20 },
  proposalButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  choiceBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceBtnText: { fontSize: 14.5 },
  pickersWrap: {
    marginTop: 8,
    gap: 10,
  },
  datePillRow: { gap: 8, paddingVertical: 2 },
  datePill: {
    width: 58,
    height: 86,
    borderRadius: 29,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  datePillWeekday: { fontSize: 12 },
  datePillDay: { fontSize: 20 },
  conflictBox: {
    marginTop: 6,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  conflictText: { fontSize: 13 },
  primaryActions: { gap: 10 },
  moreCard: {
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },
  moreHeader: {
    minHeight: 58,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  moreTitle: { fontSize: 16 },
  moreSub: { fontSize: 13, marginTop: 2 },
  moreBody: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 18,
  },
  subLabel: { fontSize: 13.5, marginBottom: 8 },
  inputWrapperMulti: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 80,
  },
  descriptionInput: { fontSize: 14.5, lineHeight: 20 },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotSmall: { width: 7, height: 7, borderRadius: 3.5 },
  optionChipText: { fontSize: 14 },
  priorityRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
});
