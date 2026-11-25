import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  KeyboardAvoidingView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useTheme } from '../theme/useTheme';
import { FONTS } from '../theme/typography';
import { CadenceActivity } from '../theme/colors';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { useTaskStore } from '../store/useTaskStore';
import { useEnergyStore } from '../store/useEnergyStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useTimetableStore } from '../store/useTimetableStore';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';
import { aiScheduler, BestSlotResult } from '../services/aiScheduler';
import { calculateCircadianPhases } from '../engine/circadianEngine';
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
import type { Task, TaskEnergyDemand, TaskPriority } from '../types/task';

interface NewTaskScreenProps {
  editingTask?: Task | null;
  onClose?: () => void;
  onScheduled?: (taskTitle: string) => void;
}

export const NewTaskScreen: React.FC<NewTaskScreenProps> = ({
  editingTask,
  onClose,
  onScheduled,
}) => {
  const { theme, isDark } = useTheme();
  const tasks = useTaskStore((s) => s.tasks);
  const projects = useTaskStore((s) => s.projects);
  const labels = useTaskStore((s) => s.labels);
  const createTask = useTaskStore((s) => s.createTask);
  const editTask = useTaskStore((s) => s.editTask);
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
  const [scheduledDate, setScheduledDate] = useState<string>(
    initialScheduledParts?.dateStr || editingTask?.dueDate || todayStr
  );
  const [customTime, setCustomTime] = useState<string>(initialScheduledParts?.hhmm || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isAiFetching, setIsAiFetching] = useState(false);
  const phases = useMemo(() => calculateCircadianPhases(activeRoutineAtom), [activeRoutineAtom]);

  // Combine tasks, calendar events, and locked timetable classes as occupied context
  const occupiedSlots = useMemo(() => {
    const startWindow = todayStr <= scheduledDate ? todayStr : scheduledDate;
    const endWindow = todayStr >= scheduledDate ? todayStr : scheduledDate;
    const timetableEvents = expandTimetableClassesForWindow(
      timetableClasses,
      startWindow,
      endWindow,
      timeZone
    );
    return [
      ...tasks
        .filter((t) => !t.isCompleted && t.scheduledStartTime)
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
        .filter((ev) => !ev.isAllDay)
        .map((ev) => ({
          id: ev.id,
          title: ev.title,
          startTime: ev.startTime,
          endTime: ev.endTime,
        })),
    ];
  }, [tasks, calendarEvents, timetableClasses, todayStr, scheduledDate, timeZone]);

  // Instant 0-latency deterministic circadian slot
  const deterministicSlot = useMemo<BestSlotResult>(() => {
    const nowParts = getLocalTimeParts(new Date(), timeZone);
    return aiScheduler.getDeterministicBestSlot({
      taskTitle: title.trim() || 'Task',
      category: selectedActivity,
      durationMinutes,
      currentDate: isValidDateStr(scheduledDate) ? scheduledDate : nowParts.dateStr,
      nowMinutes: scheduledDate === nowParts.dateStr ? nowParts.minutesFromMidnight : 0,
      timeZone,
      routine: activeRoutineAtom,
      biometrics: dailyBiometrics,
      boosts: selectedEnergyBoostOptionsAtom,
      existingTasks: occupiedSlots,
    });
  }, [
    selectedActivity,
    durationMinutes,
    activeRoutineAtom,
    dailyBiometrics,
    selectedEnergyBoostOptionsAtom,
    occupiedSlots,
    scheduledDate,
    timeZone,
    title,
  ]);

  const [aiOverrideSlot, setAiOverrideSlot] = useState<BestSlotResult | null>(null);

  // Debounced AI enhancement triggered ONLY when creating or explicitly changed (not initial edit load)
  useEffect(() => {
    if (editingTask) return;
    let isMounted = true;
    const timer = setTimeout(async () => {
      if (!isMounted) return;
      setIsAiFetching(true);
      try {
        const nowParts = getLocalTimeParts(new Date(), timeZone);
        const targetDate = isValidDateStr(scheduledDate) ? scheduledDate : nowParts.dateStr;
        const result = await aiScheduler.getBestSlot({
          taskTitle: title.trim() || `${selectedActivity.replace('_', ' ')} block`,
          category: selectedActivity,
          durationMinutes,
          currentDate: targetDate,
          nowMinutes: targetDate === nowParts.dateStr ? nowParts.minutesFromMidnight : 0,
          timeZone,
          routine: activeRoutineAtom,
          biometrics: dailyBiometrics,
          boosts: selectedEnergyBoostOptionsAtom,
          existingTasks: occupiedSlots,
        });
        if (isMounted && result.source === 'ai') {
          setAiOverrideSlot(result);
        } else if (isMounted) {
          setAiOverrideSlot(null);
        }
      } catch {
        if (isMounted) {
          setAiOverrideSlot(null);
        }
      } finally {
        if (isMounted) {
          setIsAiFetching(false);
        }
      }
    }, 650);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedActivity, durationMinutes, activeRoutineAtom, editingTask]);

  const activeBestSlot = aiOverrideSlot || deterministicSlot;
  const chosenTime = customTime.trim() || activeBestSlot.suggested_start_time || '09:00';

  const conflictResult = useMemo(() => {
    if (!isValidDateStr(scheduledDate) || !isValidTimeHHMM(chosenTime)) {
      return { hasConflict: false, conflictingTitles: [], summary: null };
    }
    const cleanTime = normalizeHHMM(chosenTime);
    const startUtcIso = zonedDateTimeToUtcIso(scheduledDate, cleanTime, timeZone);
    const excludeIds = editingTask
      ? [editingTask.id, editingTask.scheduledEventId || `event-task-${editingTask.id}`]
      : [];
    return detectScheduleConflicts(startUtcIso, durationMinutes, occupiedSlots, excludeIds, timeZone);
  }, [scheduledDate, chosenTime, durationMinutes, occupiedSlots, editingTask, timeZone]);

  const handleManualAiRefresh = async () => {
    setIsAiFetching(true);
    try {
      const nowParts = getLocalTimeParts(new Date(), timeZone);
      const targetDate = isValidDateStr(scheduledDate) ? scheduledDate : nowParts.dateStr;
      const res = await aiScheduler.getBestSlot({
        taskTitle: title.trim() || `${selectedActivity.replace('_', ' ')} block`,
        category: selectedActivity,
        durationMinutes,
        currentDate: targetDate,
        nowMinutes: targetDate === nowParts.dateStr ? nowParts.minutesFromMidnight : 0,
        timeZone,
        routine: activeRoutineAtom,
        biometrics: dailyBiometrics,
        boosts: selectedEnergyBoostOptionsAtom,
        existingTasks: occupiedSlots,
      });
      setAiOverrideSlot(res);
      setCustomTime('');
    } finally {
      setIsAiFetching(false);
    }
  };

  const quickTimePresets = useMemo(
    () => [
      { label: `Peak (${phases.morningPeakFocus.start})`, time: phases.morningPeakFocus.start },
      { label: `Slump (${phases.postprandialDip.start})`, time: phases.postprandialDip.start },
      { label: `2nd Wind (${phases.afternoonPeak.start})`, time: phases.afternoonPeak.start },
    ],
    [phases]
  );

  const activities: { key: CadenceActivity; label: string; tintBg: string; tintBorder: string; tintText: string }[] = [
    { key: 'deep_work', label: 'Deep work', tintBg: '#18302A', tintBorder: '#38E1B0', tintText: '#38E1B0' },
    { key: 'creative_work', label: 'Creative', tintBg: '#2D2320', tintBorder: '#5C3E36', tintText: '#EBB195' },
    { key: 'learning', label: 'Learning', tintBg: '#2C281D', tintBorder: '#574A2E', tintText: '#F2CC68' },
    { key: 'exercise', label: 'Exercise', tintBg: '#321D22', tintBorder: '#633239', tintText: '#F87171' },
    { key: 'recovery', label: 'Recovery', tintBg: '#1D2A1C', tintBorder: '#3F573B', tintText: '#A4D991' },
    { key: 'meals', label: 'Meals', tintBg: '#2E281C', tintBorder: '#5A4D2E', tintText: '#E2B857' },
    { key: 'administration', label: 'Admin', tintBg: '#252432', tintBorder: '#454260', tintText: '#C9BCEB' },
    { key: 'personal', label: 'Personal', tintBg: '#2F1E28', tintBorder: '#573149', tintText: '#D885A3' },
  ];

  const durationOptions = [15, 30, 45, 60, 90, 120];

  const handleScheduleTask = async (useAiSlot: boolean = true) => {
    const finalTitle = title.trim();
    if (!finalTitle) {
      setFormError('Please enter a task title first.');
      return;
    }

    const cleanDate = scheduledDate.trim();
    if (!isValidDateStr(cleanDate)) {
      setFormError('Please enter a valid date (YYYY-MM-DD).');
      return;
    }

    if (useAiSlot && !isValidTimeHHMM(chosenTime)) {
      setFormError('Please enter a valid 24-hour time (HH:MM).');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);
    try {
      const normalizedTime = useAiSlot ? normalizeHHMM(chosenTime) : undefined;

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
          dueDate: cleanDate,
          scheduledDate: cleanDate,
          scheduledTime: normalizedTime,
          isScheduled: useAiSlot,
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
          dueDate: cleanDate,
          source: activeBestSlot.source === 'ai' && useAiSlot && !customTime ? 'ai' : 'manual',
        });

        if (useAiSlot && normalizedTime) {
          await scheduleTaskToTimeline(task.id, cleanDate, normalizedTime);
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

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111510' : theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        {/* Top Header */}
        <View style={styles.topNavRow}>
          <View>
            <Text style={[styles.brandLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              CADENCE
            </Text>
            <Text style={[styles.navTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              {editingTask ? 'Edit Task' : 'New Task'}
            </Text>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close new task screen"
            style={[
              styles.circleBtn,
              { backgroundColor: isDark ? 'rgba(29, 36, 26, 0.8)' : theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <Text style={[styles.closeIcon, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              ✕
            </Text>
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
          {formError && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{formError}</Text>
            </View>
          )}

          {/* 1. Task Title Input */}
          <View style={styles.section}>
            <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              WHAT NEEDS DOING
            </Text>
            <View
              style={[
                styles.inputWrapper,
                {
                  backgroundColor: isDark ? 'rgba(24, 30, 22, 0.8)' : 'rgba(252, 251, 247, 0.9)',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : theme.border,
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
                placeholder="e.g. Write product spec, review budget..."
                placeholderTextColor={theme.secondaryText}
                autoFocus
              />
            </View>
          </View>

          {/* 2. Notes & Description */}
          <View style={styles.section}>
            <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              NOTES & DETAILS (OPTIONAL)
            </Text>
            <View
              style={[
                styles.inputWrapperMulti,
                {
                  backgroundColor: isDark ? 'rgba(24, 30, 22, 0.8)' : 'rgba(252, 251, 247, 0.9)',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : theme.border,
                },
              ]}
            >
              <TextInput
                style={[styles.descriptionInput, { color: theme.text, fontFamily: FONTS.urbanistRegular }]}
                value={description}
                onChangeText={setDescription}
                placeholder="Add subtasks, links, or context..."
                placeholderTextColor={theme.secondaryText}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />
            </View>
          </View>

          {/* 3. Activity Category Pills */}
          <View style={styles.section}>
            <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              ACTIVITY CATEGORY
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.activitiesRow}
            >
              {activities.map((act) => {
                const isSelected = selectedActivity === act.key;
                return (
                  <TouchableOpacity
                    key={act.key}
                    style={[
                      styles.activityPill,
                      {
                        backgroundColor: isSelected
                          ? '#38E1B0'
                          : isDark
                          ? act.tintBg
                          : '#EAE6DD',
                        borderColor: isSelected
                          ? '#38E1B0'
                          : isDark
                          ? act.tintBorder
                          : '#D8D4CA',
                        borderWidth: 1,
                      },
                    ]}
                    onPress={() => {
                      setSelectedActivity(act.key);
                      setCustomTime('');
                    }}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.activityPillText,
                        {
                          color: isSelected ? '#0B2B26' : isDark ? act.tintText : '#4D5348',
                          fontFamily: isSelected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                        },
                      ]}
                    >
                      {act.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* 4. Duration Selector Chips */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                ESTIMATED DURATION
              </Text>
              <Text style={[styles.durationHighlight, { color: theme.primaryOlive, fontFamily: FONTS.dotoBold }]}>
                {durationMinutes} min
              </Text>
            </View>

            <View style={styles.durationChipsRow}>
              {durationOptions.map((mins) => {
                const isSelected = durationMinutes === mins;
                return (
                  <TouchableOpacity
                    key={mins}
                    style={[
                      styles.durationChip,
                      {
                        backgroundColor: isSelected
                          ? theme.primaryOlive
                          : isDark
                          ? 'rgba(24, 30, 22, 0.8)'
                          : theme.primarySurface,
                        borderColor: isSelected ? theme.primaryOlive : theme.border,
                      },
                    ]}
                    onPress={() => setDurationMinutes(mins)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.durationChipText,
                        {
                          color: isSelected ? '#0A0B0D' : theme.text,
                          fontFamily: isSelected ? FONTS.dotoBold : FONTS.urbanistMedium,
                        },
                      ]}
                    >
                      {mins}m
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 5. Priority Selector (includes Urgent) */}
          <View style={styles.section}>
            <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              PRIORITY
            </Text>
            <View style={styles.priorityRow}>
              {(['low', 'medium', 'high', 'urgent'] as const).map((p) => {
                const isSelected = priority === p;
                const pColor =
                  p === 'urgent'
                    ? '#EF4444'
                    : p === 'high'
                    ? '#F87171'
                    : p === 'medium'
                    ? '#F2CC68'
                    : '#38E1B0';
                return (
                  <TouchableOpacity
                    key={p}
                    style={[
                      styles.priorityBtn,
                      {
                        backgroundColor: isSelected
                          ? isDark
                            ? 'rgba(255, 255, 255, 0.12)'
                            : 'rgba(0, 0, 0, 0.08)'
                          : isDark
                          ? 'rgba(24, 30, 22, 0.6)'
                          : theme.primarySurface,
                        borderColor: isSelected ? pColor : theme.border,
                      },
                    ]}
                    onPress={() => setPriority(p)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.priorityDot, { backgroundColor: pColor }]} />
                    <Text
                      style={[
                        styles.priorityText,
                        {
                          color: isSelected ? theme.text : theme.secondaryText,
                          fontFamily: isSelected ? FONTS.urbanistBold : FONTS.urbanistMedium,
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

          {/* 5b. Energy Demand, Project & Labels */}
          <View style={styles.section}>
            <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              ENERGY DEMAND
            </Text>
            <View style={styles.priorityRow}>
              {(['low', 'medium', 'high'] as const).map((level) => {
                const isSelected = requiredEnergy === level;
                return (
                  <TouchableOpacity
                    key={level}
                    style={[
                      styles.priorityBtn,
                      {
                        backgroundColor: isSelected ? theme.primaryOlive : theme.primarySurface,
                        borderColor: isSelected ? theme.primaryOlive : theme.border,
                      },
                    ]}
                    onPress={() => setRequiredEnergy(level)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.priorityText,
                        {
                          color: isSelected ? '#0A0B0D' : theme.secondaryText,
                          fontFamily: isSelected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                          textTransform: 'capitalize',
                        },
                      ]}
                    >
                      {level}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold, marginTop: 14 }]}>
              PROJECT & LABELS
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.activitiesRow}>
              {projects.map((proj) => {
                const isSelected = projectId === proj.id;
                return (
                  <TouchableOpacity
                    key={proj.id}
                    style={[
                      styles.timePresetChip,
                      {
                        backgroundColor: isSelected ? proj.color : theme.primarySurface,
                        borderColor: isSelected ? proj.color : theme.border,
                      },
                    ]}
                    onPress={() => setProjectId(proj.id)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.timePresetText,
                        { color: isSelected ? '#FFFFFF' : theme.secondaryText },
                      ]}
                    >
                      {proj.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {labels.map((lbl) => {
                const isSelected = labelIds.includes(lbl.id);
                return (
                  <TouchableOpacity
                    key={lbl.id}
                    style={[
                      styles.timePresetChip,
                      {
                        backgroundColor: isSelected ? `${lbl.color}30` : theme.secondarySurface,
                        borderColor: isSelected ? lbl.color : theme.border,
                      },
                    ]}
                    onPress={() =>
                      setLabelIds((prev) =>
                        prev.includes(lbl.id) ? prev.filter((id) => id !== lbl.id) : [...prev, lbl.id]
                      )
                    }
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.timePresetText,
                        { color: isSelected ? lbl.color : theme.secondaryText },
                      ]}
                    >
                      #{lbl.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* 5c. Schedule Date & Time */}
          <View style={styles.section}>
            <Text style={[styles.fieldLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              DATE & TIME
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <TouchableOpacity
                style={[
                  styles.timePresetChip,
                  {
                    backgroundColor: scheduledDate === todayStr ? theme.primaryOlive : theme.primarySurface,
                    borderColor: scheduledDate === todayStr ? theme.primaryOlive : theme.border,
                  },
                ]}
                onPress={() => setScheduledDate(todayStr)}
              >
                <Text style={[styles.timePresetText, { color: scheduledDate === todayStr ? '#0A0B0D' : theme.text }]}>
                  Today
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.timePresetChip,
                  {
                    backgroundColor: scheduledDate === tomorrowStr ? theme.primaryOlive : theme.primarySurface,
                    borderColor: scheduledDate === tomorrowStr ? theme.primaryOlive : theme.border,
                  },
                ]}
                onPress={() => setScheduledDate(tomorrowStr)}
              >
                <Text style={[styles.timePresetText, { color: scheduledDate === tomorrowStr ? '#0A0B0D' : theme.text }]}>
                  Tomorrow
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View
                style={[
                  styles.inputWrapper,
                  {
                    flex: 1.3,
                    height: 46,
                    backgroundColor: isDark ? 'rgba(24, 30, 22, 0.8)' : 'rgba(252, 251, 247, 0.9)',
                    borderColor: theme.border,
                  },
                ]}
              >
                <TextInput
                  style={[styles.titleInput, { fontSize: 14, color: theme.text, fontFamily: FONTS.dotoBold }]}
                  value={scheduledDate}
                  onChangeText={setScheduledDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={theme.secondaryText}
                  autoCapitalize="none"
                />
              </View>

              <View
                style={[
                  styles.inputWrapper,
                  {
                    flex: 1,
                    height: 46,
                    backgroundColor: isDark ? 'rgba(24, 30, 22, 0.8)' : 'rgba(252, 251, 247, 0.9)',
                    borderColor: theme.border,
                  },
                ]}
              >
                <TextInput
                  style={[styles.titleInput, { fontSize: 14, color: theme.text, fontFamily: FONTS.dotoBold }]}
                  value={customTime}
                  onChangeText={setCustomTime}
                  placeholder={activeBestSlot.suggested_start_time || '09:00'}
                  placeholderTextColor={theme.secondaryText}
                  keyboardType="numbers-and-punctuation"
                  autoCapitalize="none"
                />
              </View>
            </View>

            {conflictResult.hasConflict && conflictResult.summary ? (
              <View
                style={{
                  marginTop: 10,
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  borderColor: 'rgba(245, 158, 11, 0.45)',
                  borderWidth: 1,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ color: '#FBBF24', fontSize: 12, fontFamily: FONTS.urbanistSemiBold }}>
                  ⚠ {conflictResult.summary}
                </Text>
              </View>
            ) : null}
          </View>

          {/* 6. Recommended Best Slot Card */}
          <View
            style={[
              styles.aiSlotCard,
              {
                backgroundColor: isDark ? 'rgba(24, 30, 22, 0.85)' : 'rgba(252, 251, 247, 0.92)',
                borderColor: theme.primaryOlive,
              },
            ]}
          >
            <View style={styles.aiCardHeaderRow}>
              <View style={styles.aiCardLeft}>
                <View style={styles.aiTagBadge}>
                  <Text style={styles.aiTagText}>
                    {activeBestSlot.source === 'ai'
                      ? '✨ CADENCE AI CHRONOBIOLOGY'
                      : '🧭 CIRCADIAN ENGINE (OFFLINE)'}
                  </Text>
                </View>
                <Text style={[styles.aiCardTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {customTime ? 'Custom Selected Time' : 'Best Slot Today'}
                </Text>
              </View>

              {isAiFetching ? (
                <ActivityIndicator size="small" color={theme.primaryOlive} />
              ) : (
                <Text style={[styles.aiTimeBadge, { color: theme.primaryOlive, fontFamily: FONTS.dotoBold }]}>
                  {chosenTime}
                </Text>
              )}
            </View>

            <Text style={[styles.aiReasonText, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              {isAiFetching
                ? 'Consulting Cadence AI chronobiology engine...'
                : customTime
                ? `Manually scheduled at ${customTime}`
                : activeBestSlot.reason}
            </Text>

            {/* Quick window override pills + AI Refresh */}
            <View style={styles.timePresetRow}>
              {quickTimePresets.map((preset) => {
                const isCustomMatch = customTime === preset.time;
                return (
                  <TouchableOpacity
                    key={preset.label}
                    style={[
                      styles.timePresetChip,
                      {
                        backgroundColor: isCustomMatch ? theme.primaryOlive : theme.secondarySurface,
                        borderColor: isCustomMatch ? theme.primaryOlive : theme.border,
                      },
                    ]}
                    onPress={() => setCustomTime(isCustomMatch ? '' : preset.time)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.timePresetText,
                        { color: isCustomMatch ? '#0A0B0D' : theme.secondaryText },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={[
                  styles.timePresetChip,
                  { backgroundColor: theme.secondarySurface, borderColor: theme.primaryOlive },
                ]}
                onPress={handleManualAiRefresh}
                activeOpacity={0.8}
              >
                <Text style={[styles.timePresetText, { color: theme.primaryOlive }]}>
                  ✨ Best Auto
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 7. Action CTA Buttons */}
          <View style={styles.actionButtonsCol}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Schedule task for ${chosenTime}`}
              style={[
                styles.primaryCtaBtn,
                { backgroundColor: theme.primaryOlive },
                (!title.trim() || isSubmitting) && styles.btnDisabled,
              ]}
              onPress={() => handleScheduleTask(true)}
              disabled={isSubmitting}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#0A0B0D" />
              ) : (
                <Text style={[styles.primaryCtaText, { fontFamily: FONTS.urbanistBold }]}>
                  {editingTask
                    ? conflictResult.hasConflict
                      ? `Save Changes at ${chosenTime} (Conflict)`
                      : `Save Changes (${chosenTime})`
                    : `Schedule for ${chosenTime}`}
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={editingTask ? 'Move task to backlog unscheduled' : 'Save task to backlog unscheduled'}
              style={[
                styles.secondaryCtaBtn,
                { borderColor: theme.border, backgroundColor: theme.primarySurface },
                (!title.trim() || isSubmitting) && styles.btnDisabled,
              ]}
              onPress={() => handleScheduleTask(false)}
              disabled={isSubmitting}
              activeOpacity={0.85}
            >
              <Text style={[styles.secondaryCtaText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                {editingTask ? 'Move to Backlog (Unscheduled)' : 'Save to Backlog (Unscheduled)'}
              </Text>
            </TouchableOpacity>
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
    paddingBottom: 16,
  },
  brandLabel: { fontSize: 12, letterSpacing: 1.6 },
  navTitle: { fontSize: 24, marginTop: 2 },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: { fontSize: 15 },
  scrollView: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  errorBanner: {
    backgroundColor: '#7F1D1D',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: '#FECACA', fontSize: 13 },
  section: { marginBottom: 20 },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  fieldLabel: { fontSize: 12, letterSpacing: 1.2, marginBottom: 8 },
  durationHighlight: { fontSize: 14 },
  inputWrapper: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    height: 52,
    justifyContent: 'center',
  },
  inputWrapperMulti: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 88,
  },
  titleInput: { fontSize: 16 },
  descriptionInput: { fontSize: 14, lineHeight: 20 },
  activitiesRow: { gap: 8, paddingVertical: 4 },
  activityPill: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  activityPillText: { fontSize: 13 },
  durationChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  durationChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    minWidth: 54,
    alignItems: 'center',
  },
  durationChipText: { fontSize: 13 },
  priorityRow: { flexDirection: 'row', gap: 8 },
  priorityBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  priorityDot: { width: 8, height: 8, borderRadius: 4 },
  priorityText: { fontSize: 12 },
  aiSlotCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 16,
    marginBottom: 24,
  },
  aiCardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  aiCardLeft: { flex: 1 },
  aiTagBadge: { marginBottom: 4 },
  aiTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#38E1B0',
    letterSpacing: 1.2,
  },
  aiCardTitle: { fontSize: 16 },
  aiTimeBadge: { fontSize: 24 },
  aiReasonText: { fontSize: 13, lineHeight: 18, marginBottom: 12 },
  timePresetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  timePresetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  timePresetText: {
    fontSize: 11,
    fontWeight: '600',
  },
  actionButtonsCol: { gap: 12 },
  primaryCtaBtn: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryCtaText: { fontSize: 16, fontWeight: '700', color: '#0A0B0D' },
  secondaryCtaBtn: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCtaText: { fontSize: 14 },
  btnDisabled: { opacity: 0.5 },
});
