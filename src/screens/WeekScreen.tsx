import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BookOpen, CalendarDays, Check, Plus, RefreshCw } from 'lucide-react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import Svg, { Circle } from 'react-native-svg';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { PillButton } from '../components/ui/PillButton';
import { Chip } from '../components/ui/Chip';
import { TimetableImportModal } from '../components/timetable/TimetableImportModal';
import { useTheme } from '../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { ACTIVITY_COLORS } from '../theme/colors';
import { useTaskStore } from '../store/useTaskStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useTimetableStore } from '../store/useTimetableStore';
import { useFocusStore } from '../store/useFocusStore';
import { getDeviceTimezone, getLocalDateString } from '../utils/timezone';
import { getDeviceUses24Hour } from '../utils/timePickerUtils';
import {
  buildWeekDaysSummary,
  formatPlannedTasksCount,
  formatTimeRange,
} from '../utils/weekSchedule';
import type { TodayScheduleItem } from '../utils/todaySummary';
import type { Task, TaskPriority } from '../types/task';

interface WeekScreenProps {
  onNavigateTab?: (tab: 'Today' | 'Week' | 'Profile') => void;
  onEditTask?: (task: Task) => void;
  onAddTask?: () => void;
  onLongPressAi?: () => void;
}

const PRIORITY_BADGE: Record<TaskPriority, { label: string } | null> = {
  urgent: { label: '!! Urgent' },
  high: { label: '! High' },
  medium: null,
  low: null,
};

export const WeekScreen: React.FC<WeekScreenProps> = ({ onEditTask, onAddTask }) => {
  const { theme, isDark } = useTheme();
  const bottomPadding = useTabBarBottomPadding();

  const tasks = useTaskStore((s) => s.tasks);
  const tasksLoading = useTaskStore((s) => s.isLoading);
  const tasksError = useTaskStore((s) => s.lastError);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const toggleTaskCompletion = useTaskStore((s) => s.toggleTaskCompletion);

  const calendarEvents = useCalendarStore((s) => s.events);
  const timetableClasses = useTimetableStore((s) => s.classes);
  const timetableLoading = useTimetableStore((s) => s.isLoading);
  const timetableError = useTimetableStore((s) => s.error);
  const fetchClasses = useTimetableStore((s) => s.fetchClasses);
  const skipOccurrenceDate = useTimetableStore((s) => s.skipOccurrenceDate);
  const activeSession = useFocusStore((s) => s.activeSession);

  const timeZone = getDeviceTimezone();
  const todayStr = getLocalDateString(new Date(), timeZone);
  const use24Hour = getDeviceUses24Hour();

  const [selectedDateStr, setSelectedDateStr] = useState<string>(todayStr);
  const [showTimetableModal, setShowTimetableModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const weekDays = useMemo(
    () =>
      buildWeekDaysSummary({
        todayStr,
        tasks,
        calendarEvents,
        timetableClasses,
        timeZone,
        numDays: 7,
      }),
    [todayStr, tasks, calendarEvents, timetableClasses, timeZone]
  );

  const selectedDay = useMemo(
    () => weekDays.find((d) => d.dateStr === selectedDateStr) || weekDays[0],
    [weekDays, selectedDateStr]
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([fetchTasks(), fetchClasses()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleClassPress = (item: TodayScheduleItem) => {
    const details = [
      formatTimeRange(item.startTime, item.endTime, use24Hour),
      item.location || '',
    ]
      .filter(Boolean)
      .join(' · ');

    if (!item.timetableClassId || !item.occurrenceDate) {
      Alert.alert(item.title, details);
      return;
    }

    const classId = item.timetableClassId;
    const occDate = item.occurrenceDate;

    Alert.alert(item.title, details, [
      { text: 'Keep on schedule', style: 'cancel' },
      {
        text: 'Skip this day',
        style: 'destructive',
        onPress: () => {
          void skipOccurrenceDate(classId, occDate);
        },
      },
    ]);
  };

  const isLoadingInitial =
    (tasksLoading || timetableLoading) && tasks.length === 0 && timetableClasses.length === 0;
  const combinedError = tasksError || timetableError;
  const cardStyle = { backgroundColor: theme.cardGlassBg, borderColor: theme.cardGlassBorder };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerTextWrap}>
            <Text accessibilityRole="header" style={[styles.headerTitle, { color: theme.text }]}>
              Your <Text style={styles.headerTitleBold}>week</Text>
            </Text>
            <Text style={[styles.headerSubtitle, { color: theme.secondaryText }]}>
              Next 7 days of tasks and classes
            </Text>
          </View>

          <PillButton
            label="Import timetable"
            icon={BookOpen}
            variant="outline"
            accessibilityLabel="Import class timetable"
            onPress={() => setShowTimetableModal(true)}
          />
        </View>

        {combinedError ? (
          <View style={[styles.errorBanner, { backgroundColor: theme.primarySurface, borderColor: theme.error }]}>
            <Text style={[styles.errorText, { color: theme.error }]}>{combinedError}</Text>
            <PillButton
              label="Retry"
              icon={RefreshCw}
              variant="danger"
              accessibilityLabel="Retry loading schedule"
              onPress={() => void handleRefresh()}
            />
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayStrip}
        >
          {weekDays.map((day) => {
            const isSelected = day.dateStr === selectedDay.dateStr;
            const totalItems = day.taskCount + day.classCount;
            // The ring fills with the day's load: a quarter per item, full at four or more.
            const load = Math.min(totalItems / 4, 1);
            return (
              <TouchableOpacity
                key={day.dateStr}
                onPress={() => setSelectedDateStr(day.dateStr)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${day.fullDateLabel}, ${formatPlannedTasksCount(day.taskCount)}${
                  day.classCount > 0 ? `, ${day.classCount} ${day.classCount === 1 ? 'class' : 'classes'}` : ''
                }`}
                style={styles.dayCol}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.dayShort,
                    {
                      color: isSelected ? theme.text : theme.secondaryText,
                      fontFamily: isSelected ? FONTS.urbanistBold : FONTS.urbanistSemiBold,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {day.shortDayLabel}
                </Text>
                <View style={styles.dayRingWrap}>
                  <Svg width={DAY_RING} height={DAY_RING} style={StyleSheet.absoluteFill}>
                    {isSelected ? (
                      <Circle cx={DAY_RING / 2} cy={DAY_RING / 2} r={DAY_RING / 2} fill={theme.accent} />
                    ) : (
                      <>
                        <Circle
                          cx={DAY_RING / 2}
                          cy={DAY_RING / 2}
                          r={RING_R}
                          stroke={theme.border}
                          strokeWidth={RING_STROKE}
                          fill="none"
                        />
                        {load > 0 ? (
                          <Circle
                            cx={DAY_RING / 2}
                            cy={DAY_RING / 2}
                            r={RING_R}
                            stroke={theme.accent}
                            strokeWidth={RING_STROKE}
                            strokeLinecap="round"
                            fill="none"
                            strokeDasharray={`${RING_CIRC * load} ${RING_CIRC}`}
                            transform={`rotate(-90 ${DAY_RING / 2} ${DAY_RING / 2})`}
                          />
                        ) : null}
                      </>
                    )}
                  </Svg>
                  <Text
                    style={[
                      styles.dayNumber,
                      TABULAR_NUMS_STYLE,
                      { color: isSelected ? theme.onAccent : theme.text },
                    ]}
                  >
                    {day.dayNumberLabel}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.daySummaryRow}>
          <Text accessibilityRole="header" style={[styles.selectedDayTitle, { color: theme.text }]}>
            {selectedDay.fullDateLabel}
          </Text>
          <Text style={[styles.plannedCountText, TABULAR_NUMS_STYLE, { color: theme.secondaryText }]}>
            {formatPlannedTasksCount(selectedDay.taskCount)}
            {selectedDay.classCount > 0
              ? ` · ${selectedDay.classCount} ${selectedDay.classCount === 1 ? 'class' : 'classes'}`
              : ''}
          </Text>
        </View>

        {isLoadingInitial ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={theme.accent} />
            <Text style={[styles.loadingText, { color: theme.secondaryText }]}>Loading your week...</Text>
          </View>
        ) : selectedDay.items.length === 0 ? (
          <View style={[styles.emptyCard, cardStyle]}>
            <CalendarDays size={26} color={theme.secondaryText} strokeWidth={1.8} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Nothing planned for this day.</Text>
            <Text style={[styles.emptySubtitle, { color: theme.secondaryText }]}>
              Add a task or import your class timetable to see it here.
            </Text>
            {onAddTask ? <PillButton label="Add task" icon={Plus} onPress={onAddTask} /> : null}
          </View>
        ) : (
          <View style={styles.list}>
            {selectedDay.items.map((item) => {
              const isClass = item.kind === 'class';
              const isEvent = item.kind === 'event';
              const taskObj = item.task;
              const isRunning = Boolean(taskObj && activeSession?.taskId === taskObj.id);
              const activitySpec = ACTIVITY_COLORS[item.category as keyof typeof ACTIVITY_COLORS];
              const categoryColor = activitySpec ? (isDark ? activitySpec.dark : activitySpec.light) : theme.accent;
              const priorityBadge =
                taskObj && PRIORITY_BADGE[taskObj.priority] ? PRIORITY_BADGE[taskObj.priority] : null;
              const repeatLabel =
                taskObj?.repeatRule && taskObj.repeatRule !== 'none' ? `Repeats ${taskObj.repeatRule}` : null;
              const timeLabel = formatTimeRange(item.startTime, item.endTime, use24Hour);

              if (isClass || isEvent) {
                // Fixed commitments read as solid pastel cards, set apart from movable tasks.
                const ink = theme.pastel.sky.text;
                return (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={isClass ? 0.78 : 1}
                    onPress={isClass ? () => handleClassPress(item) : undefined}
                    disabled={!isClass}
                    accessibilityRole={isClass ? 'button' : undefined}
                    accessibilityLabel={`${item.title}, ${item.categoryLabel}, ${timeLabel}`}
                    style={[styles.itemCard, { backgroundColor: theme.pastel.sky.bg, borderColor: theme.pastel.sky.bg }]}
                  >
                    <View style={styles.topMetaRow}>
                      <Chip label={isClass ? 'Class' : item.categoryLabel} tone="peach" />
                      <Text style={[styles.timeRange, TABULAR_NUMS_STYLE, { color: ink }]}>{timeLabel}</Text>
                    </View>
                    <Text style={[styles.itemTitle, { color: ink }]}>{item.title}</Text>
                    {item.location ? <Text style={[styles.itemDetail, { color: ink }]}>{item.location}</Text> : null}
                  </TouchableOpacity>
                );
              }

              return (
                <View
                  key={item.id}
                  style={[styles.itemCard, cardStyle, isRunning && { borderColor: theme.accent }]}
                >
                  <View style={styles.topMetaRow}>
                    <View style={styles.chipRow}>
                      <Chip label={item.categoryLabel} tone="peach" dotColor={categoryColor} />
                      {isRunning ? <Chip label="In progress" tone="sky" /> : null}
                      {priorityBadge ? <Chip label={priorityBadge.label} /> : null}
                    </View>
                    <Text style={[styles.timeRange, TABULAR_NUMS_STYLE, { color: theme.secondaryText }]}>
                      {timeLabel}
                    </Text>
                  </View>

                  <View style={styles.taskBodyRow}>
                    <TouchableOpacity
                      style={styles.itemBody}
                      onPress={() => {
                        if (taskObj) onEditTask?.(taskObj);
                      }}
                      disabled={!taskObj}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${item.title}, ${timeLabel}`}
                    >
                      <Text
                        style={[
                          styles.itemTitle,
                          { color: theme.text },
                          taskObj?.isCompleted && styles.itemTitleDone,
                        ]}
                      >
                        {item.title}
                      </Text>
                      {repeatLabel ? (
                        <Text style={[styles.itemDetail, { color: theme.secondaryText }]}>{repeatLabel}</Text>
                      ) : null}
                    </TouchableOpacity>

                    {taskObj ? (
                      <TouchableOpacity
                        onPress={() => void toggleTaskCompletion(taskObj.id)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: taskObj.isCompleted }}
                        accessibilityLabel={`Mark ${item.title} done`}
                        style={[
                          styles.checkSquare,
                          taskObj.isCompleted
                            ? { backgroundColor: theme.accent, borderColor: theme.accent }
                            : { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                        ]}
                      >
                        <Check
                          size={20}
                          color={taskObj.isCompleted ? theme.onAccent : theme.secondaryText}
                          strokeWidth={2.6}
                        />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <TimetableImportModal visible={showTimetableModal} onClose={() => setShowTimetableModal(false)} />
    </SafeAreaView>
  );
};

const DAY_RING = 52;
const RING_STROKE = 3;
const RING_R = DAY_RING / 2 - RING_STROKE / 2 - 1;
const RING_CIRC = 2 * Math.PI * RING_R;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 18,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 160,
  },
  headerTitle: {
    fontFamily: FONTS.urbanistLight,
    fontSize: 32,
    letterSpacing: -0.5,
  },
  headerTitleBold: {
    fontFamily: FONTS.urbanistBold,
  },
  headerSubtitle: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 14,
    marginTop: 2,
  },
  errorBanner: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    fontFamily: FONTS.urbanistMedium,
    fontSize: 13.5,
  },
  dayStrip: {
    gap: 6,
    paddingBottom: 6,
  },
  dayCol: {
    width: 58,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  dayShort: {
    fontSize: 12.5,
  },
  dayRingWrap: {
    width: DAY_RING,
    height: DAY_RING,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 18,
  },
  daySummaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 18,
    marginBottom: 12,
  },
  selectedDayTitle: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 21,
    letterSpacing: -0.2,
  },
  plannedCountText: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 13.5,
  },
  loadingState: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 32,
  },
  loadingText: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 14,
  },
  emptyCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 17,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 6,
  },
  list: {
    gap: 10,
  },
  itemCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  topMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    flexShrink: 1,
  },
  timeRange: {
    fontFamily: FONTS.urbanistSemiBold,
    fontSize: 13,
  },
  taskBodyRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },
  itemBody: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    gap: 4,
  },
  itemTitle: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 17,
    lineHeight: 22,
  },
  itemTitleDone: {
    textDecorationLine: 'line-through',
    opacity: 0.6,
  },
  itemDetail: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 13,
  },
  checkSquare: {
    width: 52,
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
