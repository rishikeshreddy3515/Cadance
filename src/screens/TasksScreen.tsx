import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import { useTheme } from '../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { CadenceActivity, ACTIVITY_COLORS } from '../theme/colors';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { TaskCoverFlow3D, CoverFlowTaskItem } from '../components/tasks/TaskCoverFlow3D';
import { TaskDetailModal } from '../components/tasks/TaskDetailModal';
import { useTaskStore } from '../store/useTaskStore';
import { useFocusStore } from '../store/useFocusStore';
import { Task } from '../types/task';
import { CadenceTabBar, NavTab } from '../navigation/CadenceTabBar';
import { getDeviceTimezone, utcIsoToLocalParts } from '../utils/timezone';
import { TimetableImportModal } from '../components/timetable/TimetableImportModal';

interface TasksScreenProps {
  onAddTask?: () => void;
  onEditTask?: (task: Task) => void;
  onNavigateTab?: (tab: NavTab) => void;
  onLongPressAi?: () => void;
}

export const TasksScreen: React.FC<TasksScreenProps> = ({
  onAddTask,
  onEditTask,
  onNavigateTab,
  onLongPressAi,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const bottomPad = useTabBarBottomPadding();
  const tasks = useTaskStore((s) => s.tasks);
  const toggleTaskCompletion = useTaskStore((s) => s.toggleTaskCompletion);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const scheduleTaskToTimeline = useTaskStore((s) => s.scheduleTaskToTimeline);
  const duplicateTask = useTaskStore((s) => s.duplicateTask);
  const deleteTask = useTaskStore((s) => s.deleteTask);

  const openTaskActions = (task: Task) => {
    const buttons: { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }[] = [
      { text: 'Edit', onPress: () => onEditTask?.(task) },
      { text: 'Duplicate', onPress: () => { void duplicateTask(task.id); } },
    ];
    if (!task.isCompleted) {
      buttons.push({
        text: '▶ Start Focus',
        onPress: () => { void useFocusStore.getState().startFocus(task); },
      });
      buttons.push({
        text: 'Auto-Slot',
        onPress: () => { void scheduleTaskToTimeline(task.id); },
      });
    }
    buttons.push({
      text: 'Delete',
      style: 'destructive',
      onPress: () => { void deleteTask(task.id); },
    });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(task.title, 'Choose an action', buttons);
  };

  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [showTimetableModal, setShowTimetableModal] = useState(false);
  const [viewingTask, setViewingTask] = useState<Task | null>(null);
  const [selectedCoverIndex, setSelectedCoverIndex] = useState(0);
  const timeZone = getDeviceTimezone();

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const filterOptions = [
    { id: 'all', label: 'All' },
    { id: 'deep_work', label: 'Deep work' },
    { id: 'creative_work', label: 'Creative' },
    { id: 'administration', label: 'Admin' },
    { id: 'exercise', label: 'Exercise' },
    { id: 'recovery', label: 'Recovery' },
    { id: 'done', label: 'Done' },
  ];

  const totalTasks = tasks.length;
  const peakTasksCount = tasks.filter((t) => Boolean(t.isInPeakWindow)).length;
  const peakPercentage = totalTasks > 0 ? Math.round((peakTasksCount / totalTasks) * 100) : 0;

  const deepCount = tasks.filter((t) => (t.taskCategory || t.category) === 'deep_work').length;
  const creativeCount = tasks.filter((t) => (t.taskCategory || t.category) === 'creative_work').length;
  const adminCount = tasks.filter((t) => (t.taskCategory || t.category) === 'administration').length;
  const otherCount = tasks.filter(
    (t) => !['deep_work', 'creative_work', 'administration'].includes((t.taskCategory || t.category) as string)
  ).length;

  const coverFlowItems: CoverFlowTaskItem[] = useMemo(() => {
    const activeTasks = tasks.filter((t) => !t.isCompleted);
    if (activeTasks.length === 0) {
      return [
        {
          id: 'empty-card',
          title: 'Tap + to add a task',
          category: 'deep_work',
          durationMinutes: 45,
          bestTime: '09:00',
          windowLabel: 'Peak Focus',
          isEmerald: true,
          userCount: 1,
          tabLabel: 'Add Task',
        },
      ];
    }

    return activeTasks.map((t, idx) => {
      const localParts = t.scheduledStartTime
        ? utcIsoToLocalParts(t.scheduledStartTime, timeZone)
        : null;
      const timePart = localParts ? localParts.hhmm : 'Unsched.';
      const cat = (t.taskCategory || t.category || 'deep_work') as CadenceActivity;
      const isPeak = Boolean(t.isInPeakWindow);

      return {
        id: t.id,
        title: t.title,
        category: cat,
        durationMinutes: t.durationMinutes || t.estimatedDurationMinutes || 45,
        bestTime: timePart,
        windowLabel: isPeak ? 'Inside Peak' : t.scheduledStartTime ? 'Scheduled' : 'Backlog',
        isEmerald: cat === 'deep_work' || idx === 0,
        userCount: idx + 1,
        tabLabel: t.title.length > 10 ? t.title.substring(0, 8) + '...' : t.title,
      };
    });
  }, [tasks, timeZone]);

  const safeCoverIndex = Math.min(selectedCoverIndex, Math.max(0, coverFlowItems.length - 1));

  const filteredTasks = tasks.filter((t) => {
    if (selectedFilter === 'all') return !t.isCompleted;
    if (selectedFilter === 'done') return t.isCompleted;
    return !t.isCompleted && (t.taskCategory || t.category) === selectedFilter;
  });

  const handleRescheduleFromDetail = async (task: Task) => {
    await scheduleTaskToTimeline(task.id);
    setViewingTask(null);
  };

  // Sync viewingTask with live store state so toggle completion reflects immediately inside modal
  const liveViewingTask = viewingTask
    ? tasks.find((t) => t.id === viewingTask.id) || viewingTask
    : null;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        {/* Top Header */}
        <View style={styles.topHeaderRow}>
          <Text style={[styles.screenHeading, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
            Tasks
          </Text>

          <View style={styles.topActionsRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              style={[
                styles.iconBtn,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={toggleTheme}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 16 }}>{isDark ? '🌙' : '☀️'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Import timetable"
              style={[
                styles.iconBtn,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={() => setShowTimetableModal(true)}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 16 }}>📅</Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Add new task"
              style={[
                styles.iconBtn,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={onAddTask}
              activeOpacity={0.8}
            >
              <Text style={[styles.plusIcon, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                +
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Summary Hero Card */}
          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: theme.tints.oliveTint.bg,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
              },
            ]}
          >
            <View style={styles.summaryTopRow}>
              <View>
                <Text style={[styles.summaryCategory, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Task alignment
                </Text>
                <Text style={[styles.summaryTaskCount, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  <Text style={[TABULAR_NUMS_STYLE, { fontFamily: FONTS.urbanistBold }]}>{totalTasks}</Text> total task
                  {totalTasks === 1 ? '' : 's'}
                </Text>
              </View>

              <View style={[styles.leafCircle, { backgroundColor: theme.primaryOlive }]}>
                <View style={[styles.leafInnerDot, { backgroundColor: theme.background }]} />
              </View>
            </View>

            <View style={styles.summaryMetricRow}>
              <Text style={[styles.percentageDoto, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                {peakPercentage}%
              </Text>
              <Text style={[styles.percentageSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                scheduled in peak windows
              </Text>
            </View>

            {totalTasks > 0 && (
              <View style={styles.progressBarContainer}>
                {deepCount > 0 && (
                  <View
                    style={[
                      styles.progressBarSegment,
                      {
                        flex: deepCount,
                        backgroundColor: isDark ? ACTIVITY_COLORS.deep_work.dark : ACTIVITY_COLORS.deep_work.light,
                      },
                    ]}
                  />
                )}
                {creativeCount > 0 && (
                  <View
                    style={[
                      styles.progressBarSegment,
                      {
                        flex: creativeCount,
                        backgroundColor: isDark
                          ? ACTIVITY_COLORS.creative_work.dark
                          : ACTIVITY_COLORS.creative_work.light,
                      },
                    ]}
                  />
                )}
                {adminCount > 0 && (
                  <View
                    style={[
                      styles.progressBarSegment,
                      {
                        flex: adminCount,
                        backgroundColor: isDark
                          ? ACTIVITY_COLORS.administration.dark
                          : ACTIVITY_COLORS.administration.light,
                      },
                    ]}
                  />
                )}
                {otherCount > 0 && (
                  <View
                    style={[
                      styles.progressBarSegment,
                      {
                        flex: otherCount,
                        backgroundColor: isDark ? ACTIVITY_COLORS.recovery.dark : ACTIVITY_COLORS.recovery.light,
                      },
                    ]}
                  />
                )}
              </View>
            )}
          </View>

          {/* 3D Glassmorphic Task Deck (untouched component) */}
          <View style={styles.carouselSection}>
            <View style={styles.carouselHeaderRow}>
              <Text style={[styles.sectionSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                3D TASK DECK
              </Text>
              <Text style={[styles.cardCounter, TABULAR_NUMS_STYLE, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                {coverFlowItems.length > 0 ? `${safeCoverIndex + 1} / ${coverFlowItems.length}` : '0 / 0'}
              </Text>
            </View>

            <TaskCoverFlow3D
              tasks={coverFlowItems}
              selectedIndex={safeCoverIndex}
              onSelectIndex={setSelectedCoverIndex}
              activeActivity={coverFlowItems[safeCoverIndex]?.category || 'deep_work'}
              activeDuration={coverFlowItems[safeCoverIndex]?.durationMinutes || 45}
              taskTitle={coverFlowItems[safeCoverIndex]?.title || ''}
              bestTime={coverFlowItems[safeCoverIndex]?.bestTime}
              windowLabel={coverFlowItems[safeCoverIndex]?.windowLabel}
              showFloatingCorporateBadge={false}
            />
          </View>

          {/* Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filtersScrollRow}
          >
            {filterOptions.map((f) => {
              const isSelected = selectedFilter === f.id;
              return (
                <TouchableOpacity
                  key={f.id}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: isSelected ? theme.text : theme.primarySurface,
                      borderColor: theme.border,
                    },
                  ]}
                  onPress={() => setSelectedFilter(f.id)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      {
                        color: isSelected ? theme.background : theme.secondaryText,
                        fontFamily: isSelected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                      },
                    ]}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Tasks List */}
          <View style={styles.tasksListContainer}>
            {filteredTasks.length === 0 ? (
              <TouchableOpacity
                style={[styles.emptyCard, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                onPress={onAddTask}
                activeOpacity={0.8}
              >
                <Text style={[styles.emptyText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  No tasks in this category · Tap to add one
                </Text>
              </TouchableOpacity>
            ) : (
              filteredTasks.map((t) => {
                const category = (t.taskCategory || t.category || 'deep_work') as CadenceActivity;
                const spec = ACTIVITY_COLORS[category] || ACTIVITY_COLORS.deep_work;
                const color = isDark ? spec.dark : spec.light;
                const localParts = t.scheduledStartTime
                  ? utcIsoToLocalParts(t.scheduledStartTime, timeZone)
                  : null;

                return (
                  <TouchableOpacity
                    key={t.id}
                    style={[
                      styles.taskCard,
                      {
                        backgroundColor: theme.primarySurface,
                        borderColor: theme.border,
                        opacity: t.isCompleted ? 0.6 : 1,
                      },
                    ]}
                    onPress={() => setViewingTask(t)}
                    onLongPress={() => openTaskActions(t)}
                    activeOpacity={0.85}
                  >
                    <TouchableOpacity
                      style={[
                        styles.checkboxCircle,
                        {
                          borderColor: t.isCompleted ? theme.primaryOlive : theme.secondaryText,
                          backgroundColor: t.isCompleted ? theme.primaryOlive : 'transparent',
                        },
                      ]}
                      onPress={() => toggleTaskCompletion(t.id)}
                      activeOpacity={0.7}
                    >
                      {t.isCompleted && (
                        <Text style={[styles.checkMark, { color: '#0A0B0D' }]}>✓</Text>
                      )}
                    </TouchableOpacity>

                    <View style={styles.taskMiddle}>
                      <Text
                        style={[
                          styles.taskTitle,
                          {
                            color: theme.text,
                            fontFamily: FONTS.urbanistSemiBold,
                            textDecorationLine: t.isCompleted ? 'line-through' : 'none',
                          },
                        ]}
                      >
                        {t.title}
                      </Text>

                      <View style={styles.taskMetaRow}>
                        <View style={[styles.categoryDot, { backgroundColor: color }]} />
                        <Text style={[styles.categoryName, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                          {spec.label} · <Text style={[TABULAR_NUMS_STYLE, { fontFamily: FONTS.urbanistBold }]}>{t.estimatedDurationMinutes}</Text> min
                        </Text>
                      </View>
                    </View>

                    {localParts && (
                      <Text style={[styles.scheduledTimeDoto, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold, marginRight: 6 }]}>
                        {localParts.hhmm}
                      </Text>
                    )}

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`More options for ${t.title}`}
                      onPress={() => openTaskActions(t)}
                      style={{ paddingHorizontal: 8, paddingVertical: 6 }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={{ color: theme.secondaryText, fontSize: 16, fontWeight: '700' }}>⋮</Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        </ScrollView>

        <CadenceTabBar
          activeTab="Tasks"
          onSelectTab={onNavigateTab || (() => { })}
          onLongPressAi={onLongPressAi}
        />

        <TaskDetailModal
          task={liveViewingTask}
          visible={Boolean(liveViewingTask)}
          onClose={() => setViewingTask(null)}
          onReschedule={handleRescheduleFromDetail}
          onEdit={(task) => onEditTask?.(task)}
          onDuplicate={(task) => {
            void duplicateTask(task.id);
          }}
        />

        <TimetableImportModal
          visible={showTimetableModal}
          onClose={() => setShowTimetableModal(false)}
        />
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
  topHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  screenHeading: { fontSize: 32 },
  topActionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusIcon: { fontSize: 22, lineHeight: 24 },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 110,
  },
  summaryCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 20,
    marginBottom: 20,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  summaryCategory: { fontSize: 17 },
  summaryTaskCount: { fontSize: 13, marginTop: 2 },
  leafCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leafInnerDot: { width: 8, height: 8, borderRadius: 4 },
  summaryMetricRow: { marginBottom: 14 },
  percentageDoto: { fontSize: 42, lineHeight: 44 },
  percentageSubtitle: { fontSize: 13, marginTop: 4 },
  progressBarContainer: {
    height: 6,
    borderRadius: 3,
    flexDirection: 'row',
    overflow: 'hidden',
    gap: 2,
  },
  progressBarSegment: { height: '100%', borderRadius: 2 },
  carouselSection: { marginBottom: 24 },
  carouselHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  sectionSubtitle: {
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  cardCounter: { fontSize: 13 },
  filtersScrollRow: { gap: 8, marginBottom: 18, paddingVertical: 2 },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  filterPillText: { fontSize: 13 },
  tasksListContainer: { gap: 10 },
  emptyCard: {
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
  },
  emptyText: { fontSize: 14 },
  taskCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  checkboxCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { fontSize: 13, fontWeight: '700' },
  taskMiddle: { flex: 1 },
  taskTitle: { fontSize: 16, marginBottom: 3 },
  taskMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  categoryDot: { width: 7, height: 7, borderRadius: 3.5 },
  categoryName: { fontSize: 12 },
  scheduledTimeDoto: { fontSize: 14 },
});
