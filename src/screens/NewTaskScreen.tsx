import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useTaskStore } from '../store/useTaskStore';
import { useEnergyStore } from '../store/useEnergyStore';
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
      existingTasks: tomorrowOccupied,
    });
    return { dateStr: tomorrowStr, slot: tomorrowCandidate };
  }, [
    selectedActivity,
    durationMinutes,
    activeRoutineAtom,
    dailyBiometrics,
    selectedEnergyBoostOptionsAtom,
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
    <View style={[styles.container, { backgroundColor: isDark ? '#111510' : theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topNavRow}>
          <Text style={[styles.navTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
            {editingTask ? 'Edit task' : 'New task'}
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[
              styles.circleBtn,
              { backgroundColor: isDark ? 'rgba(29, 36, 26, 0.9)' : theme.primarySurface, borderColor: theme.border },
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
              <View accessibilityLiveRegion="polite" style={styles.errorBanner}>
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
                    backgroundColor: theme.primarySurface,
                    borderColor: theme.border,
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
                <Text style={[styles.durationHighlight, TABULAR_NUMS_STYLE, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  {durationMinutes} min
                </Text>
              </View>

              <DurationPicker value={durationMinutes} onChange={setDurationMinutes} />
            </View>

            <View
              style={[
                styles.proposalCard,
                { backgroundColor: theme.primarySurface, borderColor: theme.primaryOlive },
              ]}
            >
              <Text style={[styles.proposalBadge, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                {isPickingTime && pickedTime ? 'Picked time' : 'Suggested time'}
              </Text>

              <Text style={[styles.proposalHeadline, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                Best time: {dayWord} {formatTimeForDisplay(effectiveTime)}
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
                      backgroundColor: !isPickingTime ? theme.primaryOlive : theme.secondarySurface,
                      borderColor: !isPickingTime ? theme.primaryOlive : theme.border,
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
                        color: !isPickingTime ? theme.onPrimaryOlive : theme.text,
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
                      backgroundColor: isPickingTime ? theme.primaryOlive : theme.secondarySurface,
                      borderColor: isPickingTime ? theme.primaryOlive : theme.border,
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
                        color: isPickingTime ? theme.onPrimaryOlive : theme.text,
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
                  <DateField
                    label="Date"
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
                <View style={styles.conflictBox}>
                  <Text
                    style={[
                      styles.conflictText,
                      {
                        color: isDark ? '#FBBF24' : '#92400E',
                        fontFamily: FONTS.urbanistSemiBold,
                      },
                    ]}
                  >
                    {conflictResult.summary}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.primaryActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={editingTask ? 'Save task' : 'Add task'}
                style={[styles.primaryCtaBtn, { backgroundColor: theme.primaryOlive }]}
                onPress={() => void handleSave(true)}
                disabled={isSubmitting}
                activeOpacity={0.85}
              >
                {isSubmitting ? (
                  <ActivityIndicator color={theme.onPrimaryOlive} />
                ) : (
                  <Text style={[styles.primaryCtaText, { color: theme.onPrimaryOlive, fontFamily: FONTS.urbanistBold }]}>
                    {editingTask ? 'Save' : 'Add task'}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={editingTask ? 'Remove scheduled time and save' : 'Save without a time'}
                style={[
                  styles.secondaryCtaBtn,
                  { backgroundColor: theme.primarySurface, borderColor: theme.border },
                ]}
                onPress={() => void handleSave(false)}
                disabled={isSubmitting}
                activeOpacity={0.85}
              >
                <Text style={[styles.secondaryCtaText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  {editingTask ? 'Save without a time' : 'Save without a time'}
                </Text>
              </TouchableOpacity>

              {editingTask ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Delete task"
                  style={[styles.deleteBtn, { borderColor: 'rgba(239, 68, 68, 0.5)' }]}
                  onPress={() => void handleDelete()}
                  disabled={isSubmitting}
                  activeOpacity={0.85}
                >
                  <Trash2 size={16} color={theme.error} strokeWidth={2.2} />
                  <Text style={[styles.deleteBtnText, { color: theme.error, fontFamily: FONTS.urbanistSemiBold }]}>
                    Delete
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={[styles.moreCard, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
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
                        { backgroundColor: theme.secondarySurface, borderColor: theme.border },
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
                                backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                                borderColor: selected ? theme.primaryOlive : theme.border,
                              },
                            ]}
                            onPress={() => setSelectedActivity(act.key)}
                            activeOpacity={0.8}
                          >
                            <View style={[styles.dotSmall, { backgroundColor: selected ? theme.onPrimaryOlive : dot }]} />
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onPrimaryOlive : theme.text,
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
                                backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                                borderColor: selected ? theme.primaryOlive : theme.border,
                              },
                            ]}
                            onPress={() => setPriority(p)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onPrimaryOlive : theme.text,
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
                                backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                                borderColor: selected ? theme.primaryOlive : theme.border,
                              },
                            ]}
                            onPress={() => setRequiredEnergy(level)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onPrimaryOlive : theme.text,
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
                                backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                                borderColor: selected ? theme.primaryOlive : theme.border,
                              },
                            ]}
                            onPress={() => setProjectId(proj.id)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onPrimaryOlive : theme.text,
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
                                backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                                borderColor: selected ? theme.primaryOlive : theme.border,
                              },
                            ]}
                            onPress={() => toggleLabel(lbl.id)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onPrimaryOlive : theme.text,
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
                                backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                                borderColor: selected ? theme.primaryOlive : theme.border,
                              },
                            ]}
                            onPress={() => setRepeatRule(opt.key)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.optionChipText,
                                {
                                  color: selected ? theme.onPrimaryOlive : theme.text,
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
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 0,
  },
  topNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },
  navTitle: { fontSize: 26 },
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
    gap: 18,
  },
  errorBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: { color: '#F87171', fontSize: 13.5 },
  section: {},
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  fieldLabel: { fontSize: 14, marginBottom: 8 },
  durationHighlight: { fontSize: 14, marginBottom: 8 },
  inputWrapper: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    minHeight: 54,
    justifyContent: 'center',
  },
  titleInput: { fontSize: 16 },
  proposalCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 16,
    gap: 8,
  },
  proposalBadge: { fontSize: 12.5 },
  proposalHeadline: { fontSize: 20 },
  proposalReason: { fontSize: 13.5, lineHeight: 19 },
  proposalButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  choiceBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceBtnText: { fontSize: 14 },
  pickersWrap: {
    marginTop: 8,
    gap: 10,
  },
  conflictBox: {
    marginTop: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  conflictText: { color: '#FBBF24', fontSize: 12.5 },
  primaryActions: { gap: 10 },
  primaryCtaBtn: {
    minHeight: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaText: { fontSize: 16, color: '#0A0B0D' },
  secondaryCtaBtn: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCtaText: { fontSize: 14 },
  deleteBtn: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  deleteBtnText: { fontSize: 14, color: '#EF4444' },
  moreCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  moreHeader: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  moreTitle: { fontSize: 15.5 },
  moreSub: { fontSize: 12.5, marginTop: 2 },
  moreBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 16,
  },
  subLabel: { fontSize: 13, marginBottom: 8 },
  inputWrapperMulti: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 80,
  },
  descriptionInput: { fontSize: 14, lineHeight: 20 },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotSmall: { width: 7, height: 7, borderRadius: 3.5 },
  optionChipText: { fontSize: 13 },
  priorityRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
});
