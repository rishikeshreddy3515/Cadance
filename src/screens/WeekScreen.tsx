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
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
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
  const errorColor = theme.error;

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
            tintColor={theme.primaryOlive}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>Week</Text>
            <Text style={[styles.headerSubtitle, { color: theme.secondaryText }]}>
              Next 7 days of tasks and classes
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => setShowTimetableModal(true)}
            accessibilityRole="button"
            accessibilityLabel="Import class timetable"
            style={[
              styles.importBtn,
              {
                backgroundColor: theme.primarySurface,
                borderColor: theme.border,
              },
            ]}
          >
            <BookOpen size={15} color={theme.primaryOlive} strokeWidth={2} />
            <Text style={[styles.importBtnText, { color: theme.text }]}>
              Import timetable
            </Text>
          </TouchableOpacity>
        </View>

        {combinedError ? (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: theme.primarySurface, borderColor: errorColor },
            ]}
          >
            <Text style={[styles.errorText, { color: errorColor }]}>
              {combinedError}
            </Text>
            <TouchableOpacity
              onPress={() => void handleRefresh()}
              accessibilityRole="button"
              accessibilityLabel="Retry loading schedule"
              style={[styles.retryBtn, { borderColor: errorColor }]}
            >
              <RefreshCw size={14} color={errorColor} />
              <Text style={[styles.retryText, { color: errorColor }]}>Retry</Text>
            </TouchableOpacity>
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
            return (
              <TouchableOpacity
                key={day.dateStr}
                onPress={() => setSelectedDateStr(day.dateStr)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${day.fullDateLabel}, ${formatPlannedTasksCount(day.taskCount)}`}
                style={[
                  styles.dayPill,
                  {
                    backgroundColor: isSelected ? theme.primaryOlive : theme.primarySurface,
                    borderColor: isSelected ? theme.primaryOlive : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayShort,
                    { color: isSelected ? theme.onPrimaryOlive : theme.secondaryText },
                  ]}
                  numberOfLines={1}
                >
                  {day.shortDayLabel}
                </Text>
                <Text
                  style={[
                    styles.dayNumber,
                    TABULAR_NUMS_STYLE,
                    { color: isSelected ? theme.onPrimaryOlive : theme.text },
                  ]}
                >
                  {day.dayNumberLabel}
                </Text>
                <View style={styles.dotSlot}>
                  {totalItems > 0 ? (
                    <View
                      style={[
                        styles.dayDot,
                        { backgroundColor: isSelected ? theme.onPrimaryOlive : theme.primaryOlive },
                      ]}
                    />
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.daySummaryRow}>
          <Text style={[styles.selectedDayTitle, { color: theme.text }]}>
            {selectedDay.fullDateLabel}
          </Text>
          <View style={styles.countGroup}>
            <Text style={[styles.plannedCountText, TABULAR_NUMS_STYLE, { color: theme.secondaryText }]}>
              {formatPlannedTasksCount(selectedDay.taskCount)}
              {selectedDay.classCount > 0
                ? ` · ${selectedDay.classCount} ${selectedDay.classCount === 1 ? 'class' : 'classes'}`
                : ''}
            </Text>
          </View>
        </View>

        {isLoadingInitial ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={theme.primaryOlive} />
            <Text style={[styles.loadingText, { color: theme.secondaryText }]}>
              Loading your week...
            </Text>
          </View>
        ) : selectedDay.items.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
          >
            <CalendarDays size={26} color={theme.secondaryText} strokeWidth={1.8} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Nothing planned for this day.
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.secondaryText }]}>
              Add a task or import your class timetable to see it here.
            </Text>
            {onAddTask ? (
              <TouchableOpacity
                onPress={onAddTask}
                accessibilityRole="button"
                accessibilityLabel="Add task"
                style={[styles.emptyBtn, { backgroundColor: theme.primaryOlive }]}
              >
                <Plus size={16} color={theme.onPrimaryOlive} strokeWidth={2.4} />
                <Text style={[styles.emptyBtnText, { color: theme.onPrimaryOlive }]}>Add task</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View style={styles.list}>
            {selectedDay.items.map((item) => {
              const isClass = item.kind === 'class';
              const isEvent = item.kind === 'event';
              const taskObj = item.task;
              const isRunning = Boolean(taskObj && activeSession?.taskId === taskObj.id);
              const activitySpec = ACTIVITY_COLORS[item.category as keyof typeof ACTIVITY_COLORS];
              const accentColor = activitySpec
                ? isDark
                  ? activitySpec.dark
                  : activitySpec.light
                : theme.primaryOlive;
              const priorityBadge =
                taskObj && PRIORITY_BADGE[taskObj.priority] ? PRIORITY_BADGE[taskObj.priority] : null;
              const repeatLabel =
                taskObj?.repeatRule && taskObj.repeatRule !== 'none'
                  ? `Repeats ${taskObj.repeatRule}`
                  : null;

              if (isClass || isEvent) {
                return (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={isClass ? 0.78 : 1}
                    onPress={isClass ? () => handleClassPress(item) : undefined}
                    disabled={!isClass}
                    accessibilityRole={isClass ? 'button' : undefined}
                    accessibilityLabel={`${item.title}, ${item.categoryLabel}, ${formatTimeRange(
                      item.startTime,
                      item.endTime,
                      use24Hour
                    )}`}
                    style={[
                      styles.itemCard,
                      {
                        backgroundColor: theme.secondarySurface,
                        borderColor: theme.border,
                        borderLeftWidth: 3,
                        borderLeftColor: theme.primaryOlive,
                      },
                    ]}
                  >
                    <View style={styles.itemBody}>
                      <View style={styles.topMetaRow}>
                        <Text
                          style={[
                            styles.timeRange,
                            TABULAR_NUMS_STYLE,
                            { color: theme.secondaryText },
                          ]}
                        >
                          {formatTimeRange(item.startTime, item.endTime, use24Hour)}
                        </Text>
                        <View
                          style={[
                            styles.classTag,
                            {
                              backgroundColor: theme.tints.oliveTint.bg,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Text style={[styles.classTagText, { color: theme.tints.oliveTint.text }]}>
                            {isClass ? 'Class' : item.categoryLabel}
                          </Text>
                        </View>
                      </View>
                      <Text style={[styles.itemTitle, { color: theme.text }]}>
                        {item.title}
                      </Text>
                      {item.location ? (
                        <Text style={[styles.itemDetail, { color: theme.secondaryText }]}>
                          {item.location}
                        </Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              }

              return (
                <View
                  key={item.id}
                  style={[
                    styles.itemCard,
                    {
                      backgroundColor: theme.primarySurface,
                      borderColor: isRunning ? theme.primaryOlive : theme.border,
                    },
                  ]}
                >
                  {taskObj ? (
                    <TouchableOpacity
                      onPress={() => void toggleTaskCompletion(taskObj.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: taskObj.isCompleted }}
                      accessibilityLabel={`Mark ${item.title} done`}
                      style={styles.checkTouchArea}
                    >
                      <View
                        style={[
                          styles.checkCircle,
                          {
                            borderColor: taskObj.isCompleted ? theme.primaryOlive : theme.secondaryText,
                            backgroundColor: taskObj.isCompleted ? theme.primaryOlive : 'transparent',
                          },
                        ]}
                      >
                        {taskObj.isCompleted ? (
                          <Check size={13} color={theme.onPrimaryOlive} strokeWidth={3} />
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={styles.itemBody}
                    onPress={() => {
                      if (taskObj) onEditTask?.(taskObj);
                    }}
                    disabled={!taskObj}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${item.title}, ${formatTimeRange(
                      item.startTime,
                      item.endTime,
                      use24Hour
                    )}`}
                  >
                    <View style={styles.topMetaRow}>
                      <Text
                        style={[
                          styles.timeRange,
                          TABULAR_NUMS_STYLE,
                          { color: theme.secondaryText },
                        ]}
                      >
                        {formatTimeRange(item.startTime, item.endTime, use24Hour)}
                      </Text>
                      {isRunning ? (
                        <View
                          style={[
                            styles.classTag,
                            {
                              backgroundColor: theme.tints.oliveTint.bg,
                              borderColor: theme.primaryOlive,
                            },
                          ]}
                        >
                          <Text style={[styles.classTagText, { color: theme.tints.oliveTint.text }]}>
                            In progress
                          </Text>
                        </View>
                      ) : null}
                      {priorityBadge ? (
                        <View
                          style={[
                            styles.priorityTag,
                            { borderColor: theme.border, backgroundColor: theme.secondarySurface },
                          ]}
                        >
                          <Text style={[styles.priorityTagText, { color: theme.text }]}>
                            {priorityBadge.label}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text style={[styles.itemTitle, { color: theme.text }]}>
                      {item.title}
                    </Text>

                    <View style={styles.subMetaRow}>
                      <View style={[styles.catDot, { backgroundColor: accentColor }]} />
                      <Text style={[styles.itemDetail, { color: theme.secondaryText }]}>
                        {item.categoryLabel}
                      </Text>
                      {repeatLabel ? (
                        <Text style={[styles.itemDetail, { color: theme.secondaryText }]}>
                          · {repeatLabel}
                        </Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <TimetableImportModal
        visible={showTimetableModal}
        onClose={() => setShowTimetableModal(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 160,
  },
  headerTitle: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 28,
  },
  headerSubtitle: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 13,
    marginTop: 2,
  },
  importBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  importBtnText: {
    fontFamily: FONTS.urbanistSemiBold,
    fontSize: 13,
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorText: {
    flex: 1,
    fontFamily: FONTS.urbanistMedium,
    fontSize: 13,
  },
  retryBtn: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryText: {
    fontFamily: FONTS.urbanistSemiBold,
    fontSize: 13,
  },
  dayStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
    marginBottom: 16,
  },
  dayPill: {
    minWidth: 64,
    minHeight: 62,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayShort: {
    fontFamily: FONTS.urbanistSemiBold,
    fontSize: 12,
  },
  dayNumber: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 18,
    marginTop: 2,
  },
  dotSlot: {
    height: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  dayDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  daySummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  selectedDayTitle: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 18,
  },
  countGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  plannedCountText: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 13,
  },
  loadingState: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 14,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  emptyTitle: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 16,
    textAlign: 'center',
    marginTop: 4,
  },
  emptySubtitle: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 8,
  },
  emptyBtnText: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 14,
    color: '#111214',
  },
  list: {
    gap: 10,
  },
  itemCard: {
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 6,
  },
  checkTouchArea: {
    width: 48,
    height: 48,
    marginLeft: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
    gap: 4,
  },
  topMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  timeRange: {
    fontFamily: FONTS.urbanistSemiBold,
    fontSize: 12,
  },
  classTag: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  classTagText: {
    fontFamily: FONTS.urbanistSemiBold,
    fontSize: 11,
  },
  priorityTag: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  priorityTagText: {
    fontFamily: FONTS.urbanistSemiBold,
    fontSize: 11,
  },
  itemTitle: {
    fontFamily: FONTS.urbanistBold,
    fontSize: 16,
  },
  subMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  catDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  itemDetail: {
    fontFamily: FONTS.urbanistMedium,
    fontSize: 12,
  },
});
